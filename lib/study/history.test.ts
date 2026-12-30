// 단어는 지어낸 것이거나 명세서에 있는 것이다.
import { DefaultScheduler } from "ts-fsrs";
import { describe, expect, test } from "vitest";
import { sampleLog } from "@/lib/logs/fixture";
import type { LogEntry } from "@/lib/logs/rules";
import { createRandom, pick, shuffle } from "@/lib/quiz/random";
import { toKstIso } from "@/lib/time";
import { historyOf, type History } from "./history";
import { DEFAULT_WEIGHTS, isWeights, recallOn, scheduleOf, spread } from "./schedule";
import { toStateRows } from "./states";

const log = (at: string, changes: Partial<LogEntry> = {}) =>
  sampleLog({ answered_at: `2026-12-${at}:00.000+09:00`, ...changes });
/** 푼 시각과 등급 */
const at = (when: string, grade: number) => ({ time: Date.parse(`2026-12-${when}:00+09:00`), grade });
const only = (history: History) => [...history.values()][0];

/** 씨앗이 같으면 같은 기록. 카드와 가져온 기록, 다시 푼 답도 섞는다. */
function manyLogs(count: number, wordCount: number, seed: number): LogEntry[] {
  const random = createRandom(seed);
  const start = Date.parse("2026-10-01T00:00:00Z");
  return Array.from({ length: count }, (_, index) => {
    const correct = random.next() < 0.7;
    const attempt = random.next() < 0.2 ? 2 : 1;
    const q_type = pick(["en2ko", "ko2en", "type", "card", "import"] as const, random);
    return sampleLog({
      log_id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
      word_id: `A-01-${String(1 + Math.floor(random.next() * wordCount)).padStart(3, "0")}`,
      // 같은 시각도 생기게 분 단위로 자른다.
      answered_at: toKstIso(start + Math.floor(random.next() * 90 * 24 * 60) * 60_000),
      q_type, attempt, correct,
      scope: pick(["today", "range", "wrong"] as const, random),
      grade: attempt > 1 ? null : correct ? pick([2, 3, 4], random) : 1,
    });
  });
}

describe("언제 계산해도 같다", () => {
  const entries = manyLogs(600, 40, 1);
  const whole = toStateRows(historyOf(entries));

  test("섞거나 겹쳐 넣어도 모든 칸이 같다", () => {
    expect(whole.length).toBeGreaterThan(30);
    for (const seed of [1, 2, 3]) {
      expect(toStateRows(historyOf(shuffle(entries, createRandom(seed))))).toEqual(whole);
      expect(toStateRows(historyOf(shuffle([...entries, ...entries.slice(0, 200)], createRandom(seed))))).toEqual(whole);
    }
  });

  test("섞인 순서로 한 건씩 더해도 한 번에 한 것과 같고, 달라진 단어만 다시 계산한다", () => {
    const mixed = shuffle(entries, createRandom(9));
    let history: History = new Map();
    for (let count = 1; count <= mixed.length; count += 1) {
      const before = history;
      history = historyOf(mixed.slice(0, count), before);
      const { word_id } = mixed[count - 1];
      for (const [id, study] of before) if (id !== word_id) expect(history.get(id)).toBe(study);
    }
    expect(history).toEqual(historyOf(entries));
    expect(toStateRows(history)).toEqual(whole);
  });

  test("기록이 줄거나 시트에서 고쳐져도 남은 기록만으로 계산한 것과 같다", () => {
    const left = entries.slice(100).map((entry, index) => (index % 50 ? entry : { ...entry, correct: false, grade: 1 }));
    expect(historyOf(left, historyOf(entries))).toEqual(historyOf(left));
  });

  test("기기의 시간대가 달라도 같다", () => {
    const zone = process.env.TZ;
    try {
      for (const TZ of ["UTC", "Asia/Seoul", "America/Los_Angeles", "Pacific/Kiritimati"]) {
        process.env.TZ = TZ;
        expect(toStateRows(historyOf(entries))).toEqual(whole);
      }
    } finally {
      if (zone === undefined) delete process.env.TZ;
      else process.env.TZ = zone;
    }
  });
});

describe("한국 시간의 하루", () => {
  test("0시~9시에 푼 답도 그날의 것이다. UTC로는 전날이다", () => {
    const early = only(historyOf([log("28T00:10")]));
    const late = only(historyOf([log("28T23:50")]));
    // 마지막으로 푼 시각과 상관없이 날짜로 센다.
    expect(early.schedule).toEqual(late.schedule);
    expect(early.schedule).toMatchObject({ day: "2026-12-28" });
    expect(early.schedule.due > "2026-12-29").toBe(true);
  });

  test("밤 11시 50분과 다음 날 0시 10분은 다른 날로 세지만, 기억은 20분 지난 만큼만 늘어난다", () => {
    const across = only(historyOf([log("27T23:50"), log("28T00:10")]));
    const aDay = only(historyOf([log("27T00:10"), log("28T00:10")]));
    expect(across.schedule.day).toBe("2026-12-28");
    expect(across.tries.map(({ day }) => day)).toEqual(["2026-12-27", "2026-12-28"]);
    expect(across.schedule.stability).toBeLessThan(aDay.schedule.stability);
  });

  test("기억 확률은 시간이 갈수록 내려가고, 시계가 틀린 기록이 미래에 있어도 오류가 없다", () => {
    const schedule = scheduleOf([at("01T09:00", 3), at("04T09:00", 3)]);
    expect(recallOn("2026-12-04", schedule)).toBeCloseTo(1, 4);
    expect(recallOn("2026-11-01", schedule)).toBeCloseTo(1, 4);
    // 복습일은 목표 기억률 아래로 떨어지기 전이다.
    expect(recallOn(schedule.due, schedule)).toBeGreaterThan(0.9);
  });
});

test("ts-fsrs가 만든 FSRS-7 스케줄러와 기억의 값이 같다", async () => {
  const preset = await DefaultScheduler({ version: "FSRS-7", desiredRetention: 0.9, enableFuzz: false });
  const reviews = [at("01T09:00", 3), at("03T21:30", 2), at("03T21:33", 1), at("03T21:36", 3), at("08T08:00", 3), at("20T23:59", 4), at("31T07:10", 1)];
  const { card } = preset.forward({ history: reviews.map(({ time, grade }) => ({ reviewTime: new Date(time), rating: grade as 1 | 2 | 3 | 4 })) }).at(-1)!;
  const schedule = scheduleOf(reviews);
  for (const name of ["stability", "stabilityFast", "difficulty"] as const) {
    expect(schedule[name]).toBeCloseTo((card as unknown as Record<string, number>)[name], 6);
  }
  expect(schedule).toMatchObject({ reps: 7, lapses: 2, state: 2, due: "2027-01-01" });
});

test("맞춘 값이 바뀌면 모든 단어를 다시 계산하고, 잘못 적힌 값은 받지 않는다", () => {
  const entries = [log("20T10:00"), log("21T10:00", { word_id: "A-01-002" })];
  const mine = DEFAULT_WEIGHTS.map((each, index) => (index < 4 ? each / 2 : each));
  const before = historyOf(entries);
  const after = historyOf(entries, before, mine);
  for (const [id, study] of after) expect(study.schedule.stability).toBeLessThan(before.get(id)!.schedule.stability);
  expect(historyOf(entries, after, mine).get("A-01-001")).toBe(after.get("A-01-001"));
  expect([mine, [...DEFAULT_WEIGHTS]].every(isWeights)).toBe(true);
  for (const wrong of [null, "0.1,0.2", mine.slice(1), [...mine.slice(1), "1"], mine.map(() => NaN), mine.map(() => 1000)]) {
    expect(isWeights(wrong)).toBe(false);
  }
});

describe("무엇을 세는가", () => {
  test("시도와 오답은 첫 시도만 세고, 카드와 가져온 기록, 다시 푼 답은 기억에만 넣는다", () => {
    const study = only(historyOf([
      log("20T10:00", { q_type: "import", grade: 4 }),
      log("24T10:00", { q_type: "card", correct: false, grade: 1 }),
      log("26T10:00", { correct: false, grade: 1 }),
      log("26T10:01", { attempt: 2, correct: true }),
      log("27T10:00"),
    ]));
    expect(study).toMatchObject({ attempts: 2, wrongs: 1, schedule: { reps: 5, day: "2026-12-27" } });
    expect(study.note).toMatchObject({ rightDay: "2026-12-27" });
  });

  test("grade 칸을 쓰고, 칸이 비었을 때만 정답 여부로 대신한다", () => {
    const stability = (changes: Partial<LogEntry>) => only(historyOf([log("20T10:00", changes)])).schedule.stability;
    const [again, hard, good, easy] = [1, 2, 3, 4].map((grade) => stability({ grade }));
    expect([again, hard, good, easy].map((each) => Math.round(each * 10) / 10)).toEqual([0.1, 2.2, 3.9, 11.8]);
    expect(stability({ grade: null })).toBe(good);
    expect(stability({ grade: null, correct: false })).toBe(again);
  });

  test("처음 보자마자 맞힌 단어는 이미 알던 단어로 보고 열흘쯤 뒤에 확인한다", () => {
    const stability = (...logs: LogEntry[]) => only(historyOf(logs)).schedule.stability;
    const known = stability(log("20T10:00", { grade: 4 }));
    // 이 규칙이 생기기 전의 기록에는 3으로 적혀 있다. 걸린 시간을 보고 똑같이 다룬다.
    expect(stability(log("20T10:00", { response_ms: 3000 }))).toBe(known);
    expect(stability(log("20T10:00", { response_ms: 3001 }))).toBeLessThan(known);
    expect(stability(log("20T10:00", { response_ms: 900, q_type: "type" }))).toBeLessThan(known);
    expect(only(historyOf([log("20T10:00", { grade: 4 })])).schedule.wait).toBe(10);
    // 처음이 아니면 빨리 맞혀도 보통으로 센다.
    const [first, again] = [log("20T10:00", { correct: false, grade: 1 }), log("21T10:00", { response_ms: 900 })];
    expect(stability(first, again)).toBe(stability(first, { ...again, response_ms: 5000 }));
  });

  test("첫날 맞혔다가 틀리면 처음 맞힌 것은 찍은 것으로 본다", () => {
    const stability = (...logs: LogEntry[]) => only(historyOf(logs)).schedule.stability;
    const missed = log("20T10:05", { correct: false, grade: 1 });
    const known = log("20T10:00", { grade: 4 });
    expect(stability(known, missed)).toBe(stability({ ...known, correct: false, grade: 1 }, missed));
    // 다음 날부터는 맞힌 것을 그대로 둔다.
    const later = { ...missed, answered_at: "2026-12-21T10:05:00.000+09:00" };
    expect(stability(known, later)).toBeGreaterThan(stability({ ...known, correct: false, grade: 1 }, later));
  });

  test("뜻을 골라 본 단어면 철자를 못 쓴 것은 잊은 것으로 세지 않는다", () => {
    const [choice, spelling] = [log("20T10:00"), log("22T10:00", { q_type: "type", correct: false, grade: 1 })];
    const study = only(historyOf([choice, spelling]));
    expect(study.schedule).toEqual(only(historyOf([choice])).schedule);
    expect(study).toMatchObject({ attempts: 1, wrongs: 0, note: null });
    // 그날 공부한 것으로는 센다.
    expect(study.tries.map(({ day }) => day)).toEqual(["2026-12-20", "2026-12-22"]);
    // 쓰기로만 본 단어는 뜻을 아는지 알 수 없어 그대로 센다.
    expect(only(historyOf([spelling]))).toMatchObject({ attempts: 1, wrongs: 1, note: { misses: 1 } });
  });

  test("다시 푼 답만 있거나 시각이 잘못된 단어는 기록이 없는 것으로 본다", () => {
    expect(historyOf([log("20T10:00", { attempt: 2 }), sampleLog({ answered_at: "어제" })]).size).toBe(0);
  });
});

test("복습일은 단어마다 흩어지고, 같은 단어면 언제나 같다", () => {
  expect([1, 2].map((days) => spread(days, "A-01-001 1"))).toEqual([1, 2]);
  const days = Array.from({ length: 200 }, (_, no) => spread(8, `A-01-${no} 1`));
  expect(new Set(days)).toEqual(new Set([7, 8, 9, 10]));
  // 한날에 절반 넘게 몰리지 않는다.
  for (const day of [7, 8, 9, 10]) expect(days.filter((each) => each === day).length).toBeLessThan(100);
  expect(spread(8, "A-01-001 1")).toBe(spread(8, "A-01-001 1"));
});

test("오늘 틀린 단어는 오늘 다시 맞혔어도 내일 본다", () => {
  const wrong = { correct: false, grade: 1 } as const;
  const due = (...logs: LogEntry[]) => only(historyOf(logs)).schedule.due;
  const missed = log("20T09:00", wrong);
  expect(due(missed)).toBe("2026-12-21");
  expect(due(missed, log("20T09:02", { attempt: 2, grade: null }), log("20T10:00"))).toBe("2026-12-21");
  expect(due(log("20T09:00"), log("20T10:00", wrong))).toBe("2026-12-21");
});

test("일본어는 조금 더 잊은 뒤에 다시 본다. 가장 긴 간격은 영어와 같다", () => {
  const days = ["01T09:00", "02T09:00", "05T09:00", "12T09:00"];
  const waits = (key: string) => days.map((_, index) =>
    scheduleOf([at("01T08:00", 1), ...days.slice(0, index + 1).map((when) => at(when, 3))], key).wait);
  const [english, japanese] = [waits("A-01-001"), waits("J-01-001")];
  expect(japanese.every((wait, index) => wait >= english[index])).toBe(true);
  expect(japanese).not.toEqual(english);
  expect(japanese[0]).toBeLessThanOrEqual(3);
});

test("서로 다른 날에 떠올리기 전에는 멀리 미루지 않는다", () => {
  const waits = (...days: string[]) =>
    days.map((_, index) => only(historyOf(days.slice(0, index + 1).map((day) => log(`${day}T10:00`)))).schedule.wait);
  const [one, two, three] = waits("01", "04", "18");
  expect(one).toBe(3);
  expect([two <= 14, three <= 45, one < two, two < three]).toEqual([true, true, true, true]);
  // 하루에 여러 번 맞혀도 하루다.
  expect(only(historyOf([log("01T10:00"), log("01T11:00"), log("01T12:00")])).schedule.wait).toBe(3);
});
