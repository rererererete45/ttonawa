// 단어는 지어낸 것이거나 명세서에 있는 것이다.
import { DefaultScheduler } from "ts-fsrs";
import { describe, expect, test } from "vitest";
import { sampleLog } from "@/lib/logs/fixture";
import type { LogEntry } from "@/lib/logs/rules";
import { createRandom, pick, shuffle } from "@/lib/quiz/random";
import { toKstIso } from "@/lib/time";
import { historyOf, type History } from "./history";
import { recallOn, scheduleOf, spread } from "./schedule";
import { toStateRows } from "./states";

const log = (at: string, changes: Partial<LogEntry> = {}) =>
  sampleLog({ answered_at: `2026-12-${at}:00.000+09:00`, ...changes });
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
    expect(early.schedule).toEqual(late.schedule);
    expect(early.schedule).toMatchObject({ day: "2026-12-28" });
    expect(early.schedule.due > "2026-12-29").toBe(true);
  });

  test("밤 11시 50분과 다음 날 0시 10분은 하루 차이고, 새벽과 밤은 같은 날이다", () => {
    const across = only(historyOf([log("27T23:50"), log("28T00:10")]));
    expect(across.schedule).toEqual(scheduleOf([{ day: "2026-12-27", grade: 3 }, { day: "2026-12-28", grade: 3 }], across.word_id));
    expect(across.schedule.stability).toBeGreaterThan(2.31);
    const same = only(historyOf([log("28T00:10"), log("28T23:50")]));
    // 같은 날 또 맞힌 것으로는 간격이 늘지 않는다.
    expect(same.schedule.stability).toBe(only(historyOf([log("28T00:10")])).schedule.stability);
  });

  test("기억 확률은 복습일에 목표 기억률쯤이 되고, 시계가 틀린 기록이 미래에 있어도 오류가 없다", () => {
    const schedule = scheduleOf([{ day: "2026-12-01", grade: 3 }, { day: "2026-12-04", grade: 3 }]);
    expect(recallOn("2026-12-04", schedule)).toBe(1);
    expect(recallOn(schedule.due, schedule)).toBeCloseTo(0.9, 1);
    expect(recallOn("2026-11-01", schedule)).toBe(1);
  });
});

test("ts-fsrs가 만든 기본 스케줄러(FSRS-6, 단기 학습과 fuzz 끔)와 값이 같다", async () => {
  const preset = await DefaultScheduler({
    version: "FSRS-6", desiredRetention: 0.9, enableShortTerm: false, enableFuzz: false,
  });
  const reviews = [["01", 3], ["03", 2], ["03", 1], ["08", 3], ["20", 4], ["31", 1]] as const;
  const { card } = preset
    .forward({ history: reviews.map(([day, rating]) => ({ reviewTime: new Date(`2026-12-${day}T00:00:00Z`), rating })) })
    .at(-1)!;
  const { due, stability, difficulty, reps, lapses, state } = scheduleOf(
    reviews.map(([day, grade]) => ({ day: `2026-12-${day}`, grade })),
  );
  expect({ due, stability, difficulty, reps, lapses, state }).toEqual({
    due: card.dueAt.toISOString().slice(0, 10), stability: card.stability, difficulty: card.difficulty,
    reps: card.reps, lapses: card.lapses, state: card.state,
  });
});

describe("무엇을 세는가", () => {
  test("첫 시도만 반영하고, 카드와 가져온 기록은 FSRS에만 넣는다", () => {
    const study = only(historyOf([
      log("20T10:00", { q_type: "import", grade: 4 }),
      log("24T10:00", { q_type: "card", correct: false, grade: 1 }),
      log("26T10:00", { correct: false, grade: 1 }),
      log("26T10:01", { attempt: 2, correct: true }),
      log("27T10:00"),
    ]));
    expect(study).toMatchObject({ attempts: 2, wrongs: 1, schedule: { reps: 4, day: "2026-12-27" } });
    expect(study.note).toMatchObject({ rightDay: "2026-12-27" });
  });

  test("grade 칸을 쓰고, 칸이 비었을 때만 정답 여부로 대신한다", () => {
    const stability = (changes: Partial<LogEntry>) => only(historyOf([log("20T10:00", changes)])).schedule.stability;
    const [again, hard, good, easy] = [1, 2, 3, 4].map((grade) => stability({ grade }));
    expect([again, hard, good, easy].map((each) => Math.round(each * 10) / 10)).toEqual([0.2, 1.3, 2.3, 8.3]);
    expect(stability({ grade: null })).toBe(good);
    expect(stability({ grade: null, correct: false })).toBe(again);
  });

  test("처음 보자마자 맞힌 단어는 이미 알던 단어로 보고 한 주쯤 뒤에 확인한다", () => {
    const stability = (...logs: LogEntry[]) => only(historyOf(logs)).schedule.stability;
    const known = stability(log("20T10:00", { grade: 4 }));
    // 이 규칙이 생기기 전의 기록에는 3으로 적혀 있다. 걸린 시간을 보고 똑같이 다룬다.
    expect(stability(log("20T10:00", { response_ms: 3000 }))).toBe(known);
    expect(stability(log("20T10:00", { response_ms: 3001 }))).toBeLessThan(known);
    expect(stability(log("20T10:00", { response_ms: 900, q_type: "type" }))).toBeLessThan(known);
    // 처음이 아니면 빨리 맞혀도 보통으로 센다.
    const [first, again] = [log("20T10:00", { correct: false, grade: 1 }), log("21T10:00", { response_ms: 900 })];
    expect(stability(first, again)).toBe(stability(first, { ...again, response_ms: 5000 }));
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

test("같은 날 또 맞힌 것은 복습일을 늦추지 않고, 또 틀린 것은 앞당긴다", () => {
  const wrong = { correct: false } as const;
  const schedule = (...logs: LogEntry[]) => only(historyOf(logs)).schedule;
  const missed = log("20T09:00", wrong);
  // 오늘 틀린 단어는 오늘 다시 맞혔어도 내일 본다.
  expect(schedule(missed, log("20T10:00"), log("20T11:00"))).toEqual(schedule(missed));
  expect(schedule(missed).due).toBe("2026-12-21");
  expect(schedule(log("20T09:00"), log("20T10:00", wrong)).due).toBe("2026-12-21");
  expect(schedule(missed, log("20T10:00"), log("21T09:00")).due > "2026-12-22").toBe(true);
});
