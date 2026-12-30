// 단어는 지어낸 것이다.
import { describe, expect, test } from "vitest";
import { sampleLog } from "@/lib/logs/fixture";
import type { LogEntry } from "@/lib/logs/rules";
import { DEFAULT_SETTINGS, type Settings } from "@/lib/settings/rules";
import { addDays } from "@/lib/time";
import { foldWords } from "@/lib/words/places";
import { formatWordId, type Book, type Word } from "@/lib/words/rules";
import { topicsByDay } from "@/lib/words/view";
import { CHECKS_IN_SET, REVIEW_TIMES, SET_SIZE, TOO_HARD } from "./config";
import { historyOf } from "./history";
import {
  createTopicKey, reasonOf, reasonText, scoreOf, topicStats, type Reason,
} from "./priority";
import { proofOn } from "./proof";
import { planToday, summarize, type Plan } from "./today";

const TODAY = "2026-12-28";
const TOPICS = ["채용", "규칙", "사무", "계약"];

const makeWord = (book: Book, day: number, no: number, changes: Partial<Word> = {}): Word => ({
  word_id: formatWordId({ book, day, no }), book, day, no, topic: TOPICS[day - 1] ?? "",
  word: `${book.toLowerCase()}word${day}x${no}`, pos: "명사", meaning: `가짜 뜻 ${book}${day}-${no}`,
  memo: "", archived: false, updated_at: "", ...changes,
});
const makeBook = (book: Book, days: number, size: number) =>
  Array.from({ length: days }, (_, day) => Array.from({ length: size }, (_, no) => makeWord(book, day + 1, no + 1))).flat();

/** 며칠 전 몇 시에 푼 답 */
const answer = (word: Word, ago: number, correct = true, changes: Partial<LogEntry> = {}): LogEntry =>
  sampleLog({
    word_id: word.word_id, word: word.word, answered_at: `${addDays(TODAY, -ago)}T12:00:00.000+09:00`, correct, ...changes,
  });

function plan(
  words: readonly Word[], logs: readonly LogEntry[], settings: Partial<Settings> = {}, today = TODAY,
  missed?: ReadonlyMap<string, number>,
): Plan {
  return planToday({
    words, topics: topicsByDay(words), history: historyOf(logs), settings: { ...DEFAULT_SETTINGS, ...settings }, today,
    missed,
  });
}
const ids = ({ waiting }: Plan) => waiting.map(({ word }) => word.word_id);
/** 오늘 몫의 복습과 새 단어의 수 */
const counts = ({ waiting }: Plan) => {
  const fresh = waiting.filter(({ reason }) => reason.kind === "new").length;
  return [waiting.length - fresh, fresh];
};
const reviewIds = ({ waiting }: Plan) =>
  waiting.filter(({ reason }) => reason.kind !== "new").map(({ word }) => word.word_id);
/** 추천을 모두 첫 시도로 푼다. */
const solve = ({ waiting }: Plan, count = waiting.length, today = TODAY) =>
  waiting.slice(0, count).map(({ word }) =>
    sampleLog({ word_id: word.word_id, word: word.word, answered_at: `${today}T13:00:00.000+09:00`, scope: "today" }));

describe("우선순위 (명세서 6.2)", () => {
  test.each([
    ["가", 0.7, [5, 3], 0.357, [0.3, 0.571, 0.357, 0.393]],
    ["나", 0.9, [4, 0], 0.125, [0.1, 0.167, 0.125, 0.125]],
  ])("명세서의 계산 예시 %s", (_name, recall, word, topic, expected) => {
    const tally = ([attempts, wrongs]: number[]) => ({ attempts, wrongs });
    const { forgetting, misses, topic: weakness, priority } = scoreOf(recall, tally(word), topic);
    expect([forgetting, misses, weakness, priority].map((value) => Number(value.toFixed(3)))).toEqual(expected);
  });

  test("최근 30일의 시험만 센다. 카드와 가져온 기록, 31일째는 빠진다", () => {
    const [word] = makeBook("A", 1, 1);
    const key = createTopicKey([word], topicsByDay([word]));
    const stats = (logs: LogEntry[]) => topicStats(historyOf(logs), key, TODAY);
    const { byKey, average } = stats([
      answer(word, 29, false), answer(word, 30, false), answer(word, 0),
      answer(word, 1, false, { q_type: "card" }), answer(word, 2, false, { q_type: "import" }),
    ]);
    expect(byKey.get("1")).toMatchObject({ attempts: 2, wrongs: 1, weakness: 0.5, isWeak: false });
    expect(average).toBe(0.5);
    expect(stats([answer(word, 30, false)]).byKey.size).toBe(0);
  });

  test("한두 번 푼 주제는 약하다고 하지 않고, 내 평균 가까이에 둔다", () => {
    const words = [1, 2, 3].flatMap((day) => makeBook("A", day, 20));
    const key = createTopicKey(words, topicsByDay(words));
    const at = (day: number, no: number) => words.find((word) => word.day === day && word.no === no)!;
    const { byKey, average } = topicStats(historyOf([
      ...Array.from({ length: 20 }, (_, index) => answer(at(1, index + 1), 1, index >= 2)),
      ...Array.from({ length: 10 }, (_, index) => answer(at(2, index + 1), 1, index >= 6)),
      answer(at(3, 1), 1),
    ]), key, TODAY);
    const [one, two, three] = ["1", "2", "3"].map((each) => byKey.get(each)!);
    expect([one.isWeak, two.isWeak, three.isWeak]).toEqual([false, true, false]);
    // 한 번 풀어 맞힌 주제는 평균보다 조금 낫다고만 본다.
    expect(three.weakness).toBeLessThan(average);
    expect(three.weakness).toBeGreaterThan(average * 0.8);
  });

  test("세 책의 같은 Day와, 주제 이름이 같은 내 단어는 한 주제다", () => {
    const own = [makeWord("D", 0, 1, { topic: "규칙" }), makeWord("D", 0, 2, { topic: "여행" }), makeWord("D", 0, 3)];
    const words = [makeWord("A", 2, 1), makeWord("B", 2, 1, { topic: "규 칙" }), ...own];
    const key = createTopicKey(words, topicsByDay(words));
    expect(words.map(({ word_id }) => key(word_id))).toEqual(["2", "2", "2", "D 여행", "D "]);
    expect(key("C-02-009")).toBe("2");
  });
});

describe("추천 이유 (명세서 6.4)", () => {
  const facts = (changes: Partial<Parameters<typeof reasonOf>[1]> = {}) => ({
    isDue: true, tally: { attempts: 5, wrongs: 3 }, topic: { name: "계약", isWeak: true }, ...changes,
  });
  const because = (recall: number, changes: Parameters<typeof facts>[0] = {}, topic = 0.357) => {
    const all = facts(changes);
    return reasonText(reasonOf(scoreOf(recall, all.tally, topic), all));
  };

  test("가장 크게 기여한 항목을 쓴다", () => {
    expect(because(0.7)).toBe("최근 5번 중 3번 틀렸어요");
    expect(because(0.3)).toBe("잊을 때가 됐어요");
    expect(because(0.95, { tally: { attempts: 9, wrongs: 1 } }, 0.93)).toBe("'계약' 주제가 약해요");
    expect(reasonText({ kind: "new" })).toBe("처음 보는 단어예요");
  });

  test("사실과 맞지 않는 문구는 건너뛰고 다음으로 큰 항목을 쓴다", () => {
    const none = { attempts: 0, wrongs: 0 };
    // 오답 항목이 가장 크지만 틀린 적이 없다.
    expect(because(0.9, { tally: none })).toBe("'계약' 주제가 약해요");
    expect(because(0.9, { tally: none, topic: { name: "계약", isWeak: false } })).toBe("잊을 때가 됐어요");
    expect(because(0.9, { tally: none, topic: { name: "", isWeak: true } })).toBe("잊을 때가 됐어요");
    // 복습일이 아직 안 됐으면 잊을 때가 된 것이 아니다.
    expect(because(0.3, { isDue: false })).toBe("최근 5번 중 3번 틀렸어요");
    expect(because(0.95, { isDue: false, tally: none, topic: { name: "계약", isWeak: false } })).toBe("오답노트에 있어요");
  });
});

describe("오늘의 추천 (명세서 6.3)", () => {
  const A = makeBook("A", 4, 60);

  test("첫날은 A책 Day 1부터 순서대로 낸다", () => {
    const first = plan([...A, ...makeBook("B", 1, 5)], []);
    expect(first).toMatchObject({ goal: 20, done: 0, left: 20, overdue: 0, fresh: "all" });
    expect(ids(first)).toEqual(A.slice(0, 20).map(({ word_id }) => word_id));
    expect(summarize(first.picks)).toEqual([{ kind: "new", label: "새 단어", count: 20 }]);
  });

  test.each([
    // 복습은 새 단어 수의 3배까지 모두 본다. 넘치면 새 단어를 반으로 줄이고, 6배를 넘으면 멈춘다.
    [20, 0, "all", [0, 20]], [20, 40, "all", [40, 20]], [20, 60, "all", [60, 20]], [20, 61, "half", [60, 10]],
    [20, 120, "half", [60, 10]], [20, 121, "none", [60, 0]], [25, 76, "half", [75, 13]], [100, 121, "all", [121, 100]],
  ] as const)("하루 새 단어 %d개, 복습 %d개면 새 단어는 %s", (dailyWords, due, fresh, expected) => {
    const result = plan(A, A.slice(0, due).map((word) => answer(word, 20)), { dailyWords });
    expect(result).toMatchObject({ overdue: due, fresh, left: expected[0] + expected[1] });
    expect(counts(result)).toEqual(expected);
  });

  test("단어가 모자라면 있는 만큼만 낸다", () => {
    const few = A.slice(0, 8);
    expect(counts(plan(few, few.slice(0, 5).map((word) => answer(word, 20))))).toEqual([5, 3]);
    expect(plan([], [])).toMatchObject({ goal: 0, left: 0, waiting: [], picks: [] });
  });

  test("한 번에 30개씩 끊고, 복습과 새 단어를 고르게 섞는다", () => {
    const result = plan(A, A.slice(0, 60).map((word) => answer(word, 20)));
    expect(result.waiting).toHaveLength(80);
    expect(result.picks).toEqual(result.waiting.slice(0, SET_SIZE));
    const fresh = result.picks.filter(({ reason }) => reason.kind === "new").length;
    expect(fresh).toBeGreaterThanOrEqual(7);
    expect(fresh).toBeLessThanOrEqual(8);
  });

  test("복습은 우선순위가 높은 순, 같으면 책 순서로 낸다", () => {
    const [a, b, c, d] = A;
    const result = plan(A, [answer(a, 8), answer(b, 30), answer(c, 8, false), answer(d, 8)], { dailyWords: 10 });
    expect(reviewIds(result)).toEqual([c, b, a, d].map(({ word_id }) => word_id));
  });

  test("오답노트에 있어도 복습일까지 기다린다. 오늘 답한 단어는 어느 범위든 내지 않는다", () => {
    const [right, note, today, card, imported, missed] = A;
    const result = plan(A, [
      answer(right, 1),
      // 틀렸다가 어제 두 번째로 맞혀 며칠 뒤에 볼 단어
      answer(note, 9, false), answer(note, 8), answer(note, 5, false), answer(note, 1),
      answer(today, 9), answer(today, 0, false, { scope: "range" }),
      answer(card, 9), answer(card, 0, true, { q_type: "card" }),
      answer(imported, 20, false), answer(imported, 0, false, { q_type: "import", scope: "words" }),
      // 어제 틀린 단어의 복습일은 오늘이다.
      answer(missed, 1, false),
    ]);
    const picked = reviewIds(result);
    expect(picked).toContain(missed.word_id);
    for (const word of [right, today, card]) expect(picked).not.toContain(word.word_id);
    expect(result.done).toBe(2);
  });

  test("보관했거나 시트에서 없어진 단어는 내지 않고, 책 선택은 새 단어에만 쓴다", () => {
    const B = makeBook("B", 1, 30);
    const words = [{ ...A[0], archived: true }, ...A.slice(2, 40), { ...B[0], archived: true }, ...B.slice(1)];
    const result = plan(words, [A[0], A[1], A[2]].map((word) => answer(word, 10)), { books: ["B"] });
    expect(reviewIds(result)).toEqual([A[2].word_id]);
    expect(ids(result).filter((id) => id !== A[2].word_id)).toEqual(B.slice(1, 21).map(({ word_id }) => word_id));
    expect(result.overdue).toBe(1);
    expect(ids(plan(words, [], { books: ["C"] }))).toEqual([]);
  });
});

describe("새 단어의 순서 (주인의 결정)", () => {
  const words = [...makeBook("A", 4, 12), ...makeBook("B", 4, 12)];
  const inDay = (day: number, from: number, to: number) =>
    words.filter((word) => word.book === "A" && word.day === day).slice(from, to);
  const freshIds = (logs: LogEntry[]) =>
    plan(words, logs).waiting.filter(({ reason }) => reason.kind === "new").map(({ word }) => word.word_id);

  test("Day 1만 배우고 있으면 기록이 없는 Day 2로 건너뛰지 않고 남은 Day 1부터 낸다", () => {
    // 명세서대로면 Day 1의 약점(1/8)이 기록 없는 주제(1/2)보다 낮아 Day 2가 먼저 나왔다.
    const logs = inDay(1, 0, 6).map((word) => answer(word, 1));
    expect(freshIds(logs).slice(0, 7)).toEqual([...inDay(1, 6, 12), ...inDay(2, 0, 1)].map(({ word_id }) => word_id));
    // 많이 틀렸어도 배운 주제가 하나면 내 평균과 같다.
    const missed = inDay(1, 0, 6).map((word) => answer(word, 1, false));
    expect(freshIds(missed).slice(0, 6)).toEqual(inDay(1, 6, 12).map(({ word_id }) => word_id));
  });

  test("내 평균보다 뚜렷이 약한 주제를 약한 순으로 먼저 내고, 나머지는 책 순서다", () => {
    const logs = [
      ...inDay(1, 0, 6).map((word) => answer(word, 0)),
      ...inDay(2, 0, 6).map((word, index) => answer(word, 0, index < 1)),
      ...inDay(3, 0, 6).map((word) => answer(word, 0, false)),
    ];
    const all = ids(plan(words, logs, { dailyWords: 58 }));
    const day = (book: Book, number: number) =>
      words.filter((word) => word.book === book && word.day === number && !logs.some(({ word_id }) => word_id === word.word_id))
        .map(({ word_id }) => word_id);
    expect(all).toEqual(
      [...day("A", 3), ...day("B", 3), ...day("A", 2), ...day("B", 2), ...day("A", 1), ...day("A", 4)].slice(0, 40),
    );
  });
});

describe("오늘 몫 (주인의 결정)", () => {
  const words = makeBook("A", 4, 60);
  const past = words.slice(0, 50).map((word) => answer(word, 10));

  test("한 기기에서 12개를 풀었으면 나머지만 남고, 순서도 이어진다", () => {
    const first = plan(words, past);
    expect(first).toMatchObject({ goal: 70, done: 0, left: 70 });
    const rest = plan(words, [...past, ...solve(first, 12)]);
    expect(rest).toMatchObject({ goal: 70, done: 12, left: 58 });
    expect(new Set(ids(rest))).toEqual(new Set(ids(first).slice(12)));
  });

  test("다 풀면 마치고, 더 풀기는 하루 새 단어만큼 더 낸다", () => {
    const first = plan(words, past);
    const logs = [...past, ...solve(first)];
    const more = plan(words, logs);
    expect(more).toMatchObject({ goal: 70, done: 70, left: 0 });
    expect(counts(more)).toEqual([0, 20]);
    expect(ids(more).some((id) => ids(first).includes(id))).toBe(false);
    // 더 푼 것이 하루 몫보다 많아도 남은 수는 0이다.
    expect(plan(words, [...logs, ...solve(more, 5)])).toMatchObject({ done: 75, left: 0 });
  });

  test("밀린 복습이 남았으면 더 풀기는 그것부터 낸다", () => {
    const many = words.slice(0, 200).map((word) => answer(word, 20));
    const first = plan(words, many);
    expect(counts(first)).toEqual([20 * REVIEW_TIMES, 0]);
    expect(counts(plan(words, [...many, ...solve(first)]))).toEqual([20, 0]);
  });

  test("Day 범위로 푼 새 단어도 오늘 몫으로 세고, 같은 단어를 여러 번 풀어도 하나로 센다", () => {
    const [a, b] = words;
    const today = (word: Word, changes: Partial<LogEntry> = {}) => answer(word, 0, true, { scope: "today", ...changes });
    expect(plan(words, [
      today(a), today(a), today(a, { attempt: 2 }), today(b, { scope: "range" }), today(b, { attempt: 2 }),
    ])).toMatchObject({ done: 2, left: 18 });
  });

  test("하루 새 단어 수를 줄이면 이미 마친 것이 되고, 늘리면 남은 만큼 나온다", () => {
    const logs = solve(plan(words, []), 12);
    expect(plan(words, logs, { dailyWords: 10 }).left).toBe(0);
    expect(counts(plan(words, logs, { dailyWords: 30 }))).toEqual([0, 18]);
  });

  test("한국 시간 자정에 새 몫이 시작된다", () => {
    const at = (time: string, word: Word) =>
      sampleLog({ word_id: word.word_id, answered_at: `${time}+09:00`, scope: "today", correct: false });
    const logs = [at("2026-12-28T23:59:59.999", words[0]), at("2026-12-29T00:00:00.000", words[1])];
    expect(plan(words, logs, {}, "2026-12-28")).toMatchObject({ done: 1 });
    const next = plan(words, logs, {}, "2026-12-29");
    expect(next).toMatchObject({ done: 1, overdue: 1 });
    expect(ids(next)).toContain(words[0].word_id);
    expect(plan(words, logs, {}, "2026-12-30")).toMatchObject({ done: 0, left: 22, overdue: 2 });
  });
});

test("요약은 이유마다 수만 알려 주고 단어는 넣지 않는다", () => {
  const word = makeWord("A", 1, 1);
  const reasons: Reason[] = [{ kind: "new" }, { kind: "note" }, { kind: "new" }, { kind: "misses", attempts: 2, wrongs: 1 }];
  expect(summarize(reasons.map((reason) => ({ word, reason })))).toEqual([
    { kind: "misses", label: "최근에 틀린 단어", count: 1 },
    { kind: "note", label: "오답노트에 있는 단어", count: 1 },
    { kind: "new", label: "새 단어", count: 2 },
  ]);
});

describe("비밀과외 (명세서 3.3)", () => {
  // E책 Day 1의 1번은 A책 Day 2의 3번과 같은 단어다.
  const words = foldWords([
    ...makeBook("A", 2, 12),
    makeWord("E", 1, 1, { topic: "", word: "aword2x3", meaning: "비밀과외의 뜻" }),
    ...Array.from({ length: 11 }, (_, no) => makeWord("E", 1, no + 2, { topic: "" })),
  ]);

  test("비밀과외만 고르면 합친 단어까지 그 책의 순서와 뜻으로 낸다", () => {
    const { picks } = plan(words, [], { books: ["E"], dailyWords: 10 });
    expect(picks.map(({ word }) => word.word_id).slice(0, 3)).toEqual(["A-02-003", "E-01-002", "E-01-003"]);
    expect(picks[0].word).toMatchObject({ book: "E", day: 1, meaning: "비밀과외의 뜻" });
    expect(picks).toHaveLength(10);
  });

  test("모든 책이면 합친 단어는 원래 자리에서 한 번만 나온다", () => {
    const all = ids(plan(words, [], { dailyWords: 100 }));
    expect(all).toHaveLength(35);
    expect(all.indexOf("A-02-003")).toBe(14);
    expect(all.at(-1)).toBe("E-01-012");
  });

  test("다른 책에서 푼 기록이 이어져 새 단어로 다시 내지 않는다", () => {
    const solved = words.find(({ word_id }) => word_id === "A-02-003")!;
    expect(ids(plan(words, [answer(solved, 0)], { books: ["E"], dailyWords: 10 }))).not.toContain("A-02-003");
    const review = plan(words, [answer(solved, 9, false)], { books: ["E"], dailyWords: 10 }).waiting
      .find(({ reason }) => reason.kind !== "new");
    expect(review).toMatchObject({ reason: { kind: "forgetting" }, word: { word_id: "A-02-003", meaning: "비밀과외의 뜻" } });
  });

  test("비밀과외에만 있는 단어는 Day가 같아도 A책의 주제로 세지 않는다", () => {
    const key = createTopicKey(words, topicsByDay(words));
    expect(["A-01-001", "A-02-003", "E-01-002"].map(key)).toEqual(["1", "2", "D "]);
  });
});

describe("실전 문제에서 틀린 단어 (명세서 6.5)", () => {
  const words = [...makeBook("A", 2, 20), ...makeBook("B", 1, 20)];
  const [seen, unseen, other] = ["A-01-001", "A-02-020", "B-01-007"];
  const missedAt = (id: string, ago: number) => [id, Date.parse(`${addDays(TODAY, -ago)}T18:00:00+09:00`)] as const;
  const known = [answer(words[0], 1), answer(words[1], 1)];

  test("복습일이 아니어도, 고르지 않은 책에 있어도 맨 먼저 낸다", () => {
    const missed = new Map([missedAt(seen, 1), missedAt(unseen, 1), missedAt(other, 1)]);
    const before = plan(words, known, { books: ["A"] });
    expect(ids(before)).not.toContain(seen);
    const { picks } = plan(words, known, { books: ["A"] }, TODAY, missed);
    expect(picks.slice(0, 3).map(({ word, reason }) => [word.word_id, reason.kind])).toEqual([
      [seen, "practice"], [unseen, "practice"], [other, "practice"],
    ]);
    // 새 단어의 수는 그대로다. 이미 본 단어 하나만 복습으로 더 들어온다.
    expect(picks).toHaveLength(before.picks.length + 1);
    expect(reasonText({ kind: "practice" })).toBe("실전 문제에서 뜻을 몰라 틀렸어요");
    expect(summarize(picks)[0]).toEqual({ kind: "practice", label: "실전에서 틀린 단어", count: 3 });
  });

  test("틀린 뒤에 단어 시험으로 답했으면 원래 순서로 돌아간다", () => {
    const missed = new Map([missedAt(seen, 2)]);
    expect(ids(plan(words, known, {}, TODAY, missed))).toEqual(ids(plan(words, known)));
  });
});

describe("외운 것이 확인돼야 오늘 몫이 끝난다", () => {
  const words = makeBook("A", 3, 40);
  const day = `${TODAY}T13:00:00.000+09:00`;
  const make = (logs: readonly LogEntry[], dailyWords = 40) => {
    const history = historyOf(logs);
    return planToday({
      words, topics: topicsByDay(words), history, settings: { ...DEFAULT_SETTINGS, dailyWords }, today: TODAY,
      proof: proofOn(logs, history, TODAY),
    });
  };
  /** 바로 안 것(grade 4)과 겨우 맞힌 것(3) */
  const seen = (count: number, sure: number) => words.slice(0, count).map((word, at) =>
    sampleLog({ word_id: word.word_id, word: word.word, answered_at: day, scope: "today", grade: at < sure ? 4 : 3 }));

  test("맞히기만 한 단어는 몫에 남고, 남은 수와 외운 수의 합은 그대로다", () => {
    expect(make([])).toMatchObject({ goal: 40, done: 0, left: 40 });
    expect(make(seen(30, 18))).toMatchObject({ goal: 40, done: 18, left: 22, later: 0 });
    expect(summarize(make(seen(30, 18)).waiting)).toEqual([
      { kind: "check", label: "외웠는지 확인할 단어", count: 12 }, { kind: "new", label: "새 단어", count: 10 },
    ]);
    expect(make(seen(40, 40))).toMatchObject({ goal: 40, done: 40, left: 0 });
  });

  test("확인할 단어는 묶음의 3분의 1이 지난 뒤부터 섞고, 볼 단어가 모자라면 더 넣는다", () => {
    const kinds = ({ picks }: Plan) => picks.map(({ reason }) => reason.kind);
    const plenty = kinds(make(seen(30, 10), 100));
    expect([plenty.length, plenty.filter((kind) => kind === "check").length]).toEqual([SET_SIZE, CHECKS_IN_SET]);
    expect(plenty.indexOf("check")).toBeGreaterThanOrEqual(6);
    const few = kinds(make(seen(38, 0)));
    expect([few.length, few.filter((kind) => kind === "new").length]).toEqual([SET_SIZE, 2]);
    expect(kinds(make(seen(40, 35)))).toEqual(Array.from({ length: 5 }, () => "check"));
  });

  test("너무 많이 틀린 단어는 내일로 넘겨 몫을 끝낼 수 있게 한다", () => {
    const [word] = words;
    const misses = Array.from({ length: TOO_HARD }, (_, at) => sampleLog({
      word_id: word.word_id, word: word.word, answered_at: day.replace("13:00", `13:0${at}`), attempt: at + 1, correct: false,
    }));
    expect(make([...seen(40, 40).slice(1), ...misses])).toMatchObject({ goal: 40, done: 40, left: 0, later: 1 });
  });
});
