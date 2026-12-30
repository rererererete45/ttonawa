import { expect, test } from "vitest";
import { readEntries } from "@/lib/logs/input";
import { wrongNote } from "@/lib/logs/wrong-note";
import { formatWordId, type Word } from "@/lib/words/rules";
import { guessLog, practiceLog, sampleQuestion } from "./fixture";
import { CAUSES, practiceHistoryOf } from "./history";
import { LESSONS } from "./lessons";
import { KINDS } from "./rules";
import { askedWord, createWordFinder, missedInPractice } from "./link";
import {
  answer, goOn, indexOf, isKnown, markCause, markGuessed, startPractice, toCauseEntry, toGuessEntry, toPracticeEntry,
} from "./session";

const first = sampleQuestion();
const second = sampleQuestion({ question_id: "T-02-010", kind: "part7", answer: 2, text: 'A zorp plan.\n[Q] The word "zorp" is closest in meaning to' });
const start = () => startPractice([first, second].map((question) => ({ question, why: { kind: "day" } })));
const run = { session_id: "11111111-1111-4111-8111-111111111111", scope: "today", device: "android" } as const;

test("답하면 해설을 보고, 직접 넘겨야 다음 문제로 간다. 두 번 눌러도 답은 하나다", () => {
  const asked = start();
  expect(indexOf(asked)).toBe(0);
  const answered = answer(asked, 1, 1234.6);
  expect(answered).toMatchObject({ phase: "answered", answers: [{ picked: 1, correct: false, ms: 1235 }] });
  expect(answer(answered, 0, 1)).toBe(answered);
  expect(indexOf(answered)).toBe(0);
  const next = goOn(answered);
  expect([next.phase, indexOf(next), goOn(next)]).toEqual(["ask", 1, next]);
  expect(answer(next, 4, 1)).toBe(next);
  // 틀린 문제를 같은 시험에서 또 내지 않는다.
  expect(goOn(answer(next, 2, 1)).phase).toBe("done");
  expect(startPractice([]).phase).toBe("done");
});

test("맞힌 뒤에만 찍었다고 할 수 있고, 한 번뿐이며, 저절로 넘어가지 않는다", () => {
  const asked = start();
  expect(markGuessed(asked)).toBe(asked);
  for (const picked of [1, null]) {
    const wrong = answer(asked, picked, 1);
    expect(markGuessed(wrong)).toBe(wrong);
  }
  const right = answer(asked, 0, 1);
  const guessed = markGuessed(right);
  expect(guessed).toMatchObject({ phase: "answered", answers: [{ picked: 0, correct: true, guessed: true }] });
  expect([indexOf(guessed), guessed.answers.length, markGuessed(guessed)]).toEqual([0, 1, guessed]);
  expect([right.answers[0], guessed.answers[0]].map(isKnown)).toEqual([true, false]);
  const next = goOn(guessed);
  expect(markGuessed(next)).toBe(next);
});

test("찍었다는 기록은 앞의 줄과 같은 시험의 두 번째 줄이고, 서버의 검사를 지난다", () => {
  const right = { picked: 0, correct: true, ms: 900 };
  const now = Date.parse("2026-12-28T00:00:00Z");
  const answered = toPracticeEntry(right, first, run, now, "22222222-2222-4222-8222-222222222222");
  const guess = toGuessEntry(right, first, run, now + 5_000, "33333333-3333-4333-8333-333333333333");
  const { session_id, word_id, q_type, scope } = answered;
  expect(guess).toMatchObject({
    session_id, word_id, q_type, scope, attempt: 2, correct: false, user_answer: "찍었어요", grade: null,
    answered_at: "2026-12-28T09:00:05.000+09:00",
  });
  expect(readEntries([answered, guess])).toEqual({ entries: [answered, guess], rejected: [] });
  expect(wrongNote([answered, guess])).toEqual([]);
});

test("틀리거나 찍은 문제에만 까닭을 고르고, 다른 것을 누르면 바뀐다", () => {
  const asked = start();
  const right = answer(asked, 0, 1);
  for (const each of [asked, right]) expect(markCause(each, "word")).toBe(each);
  const wrong = markCause(answer(asked, 1, 1), "word");
  expect(wrong).toMatchObject({ phase: "answered", answers: [{ cause: "word", correct: false }] });
  expect(markCause(wrong, "word")).toBe(wrong);
  expect(markCause(wrong, "slip").answers[0].cause).toBe("slip");
  expect(markCause(markGuessed(right), "grammar").answers[0]).toMatchObject({ guessed: true, cause: "grammar" });
  const now = Date.parse("2026-12-28T00:00:00Z");
  const entry = toCauseEntry("word", wrong.answers[0], first, run, now, "44444444-4444-4444-8444-444444444444");
  expect(entry).toMatchObject({ attempt: 2, correct: false, user_answer: CAUSES.word, grade: null });
  expect(readEntries([entry])).toEqual({ entries: [entry], rejected: [] });
});

test("유형마다 푸는 순서가 있다", () => {
  for (const kind of KINDS) {
    const { steps, trap } = LESSONS[kind];
    expect(steps.length).toBeGreaterThanOrEqual(3);
    for (const text of [...steps, trap]) expect(text).toMatch(/요\.$/);
  }
});

test("기록 한 줄로 바꾸고, 서버의 검사를 지난다", () => {
  const id = "22222222-2222-4222-8222-222222222222";
  const now = Date.parse("2026-12-28T00:00:00Z");
  const entry = toPracticeEntry({ picked: 1, correct: false, ms: 900 }, second, run, now, id);
  expect(entry).toEqual({
    ...run, log_id: id, answered_at: "2026-12-28T09:00:00.000+09:00", word_id: "T-02-010", word: "blom",
    q_type: "part7", attempt: 1, correct: false, user_answer: "blam", response_ms: 900, grade: null, example_id: "",
  });
  const skipped = toPracticeEntry({ picked: null, correct: false, ms: 1 }, first, run, now, crypto.randomUUID());
  expect(skipped.user_answer).toBe("");
  expect(readEntries([entry, skipped])).toEqual({ entries: [entry, skipped], rejected: [] });
  // 등급이 있거나, 번호가 유형과 맞지 않으면 받지 않는다.
  for (const wrong of [{ grade: 1 }, { word_id: "A-01-001" }, { q_type: "en2ko", grade: 1 }]) {
    expect(readEntries([{ ...entry, ...wrong }]).rejected).toEqual([id]);
  }
  expect(wrongNote([entry])).toEqual([]);
});

const makeWord = (no: number, word: string, changes: Partial<Word> = {}): Word => ({
  word_id: formatWordId({ book: "A", day: 1, no }), book: "A", day: 1, no, topic: "", word, pos: "동사",
  meaning: "지어낸 뜻", memo: "", archived: false, updated_at: "", ...changes,
});

test("문장에서 어미가 바뀐 단어도 단어장에서 찾는다", () => {
  const find = createWordFinder([
    makeWord(1, "zorp"), makeWord(2, "blane"), makeWord(3, "flim"), makeWord(4, "carfy"), makeWord(5, "zorp up A"),
    makeWord(6, "gone", { archived: true }), makeWord(7, "zorp"),
  ]);
  const found = (text: string) => find(text)?.word_id;
  expect(["zorps", "Zorped", "zorping", "blaned", "blaning", "flimmed", "carfies", "carfied", "zorp up"].map(found)).toEqual([
    "A-01-001", "A-01-001", "A-01-001", "A-01-002", "A-01-002", "A-01-003", "A-01-004", "A-01-004", "A-01-005",
  ]);
  expect(["gone", "zor", "", "가짜"].map(found)).toEqual([undefined, undefined, undefined, undefined]);
});

test("뜻을 몰라 틀린 단어만, 다시 두 번 맞힐 때까지 알려 준다", () => {
  const find = createWordFinder([makeWord(1, "blim"), makeWord(2, "zorp")]);
  expect([askedWord(first), askedWord(second), askedWord({ ...first, kind: "pos" })]).toEqual(["blim", "zorp", null]);
  const missed = (...logs: ReturnType<typeof practiceLog>[]) => missedInPractice([first, second], practiceHistoryOf(logs), find);
  const wrong = practiceLog(first, "2026-12-01", false);
  expect(missed(wrong, practiceLog(second, "2026-12-01"))).toEqual(new Map([["A-01-001", Date.parse(wrong.answered_at)]]));
  // 찍어서 맞힌 것도 뜻을 모른 것이다.
  const right = practiceLog(first, "2026-12-01", true, { log_id: "right" });
  expect(missed(right).size).toBe(0);
  expect(missed(guessLog(first, "2026-12-01"), right)).toEqual(new Map([["A-01-001", Date.parse(right.answered_at)]]));
  expect(missed(wrong, practiceLog(first, "2026-12-04")).size).toBe(1);
  expect(missed(wrong, practiceLog(first, "2026-12-04"), practiceLog(first, "2026-12-14")).size).toBe(0);
});

test("까닭을 고르면 배울 단어도 그것을 따른다", () => {
  const grammar = sampleQuestion({ question_id: "P-01-102", kind: "pos", options: ["zorp", "zorped", "zorping", "zorps"] });
  const find = createWordFinder([makeWord(1, "blim"), makeWord(2, "zorp")]);
  const missed = (question: typeof first, user_answer?: string) => {
    const wrong = practiceLog(question, "2026-12-01", false);
    const cause = { ...wrong, log_id: "cause", attempt: 2, user_answer, answered_at: "2026-12-01T12:01:00.000+09:00" };
    const logs = user_answer ? [wrong, cause as typeof wrong] : [wrong];
    return [...missedInPractice([question], practiceHistoryOf(logs), find).keys()];
  };
  expect(missed(grammar)).toEqual([]);
  expect(missed(grammar, CAUSES.word)).toEqual(["A-01-002"]);
  expect(missed(first)).toEqual(["A-01-001"]);
  // 뜻은 알았는데 잘못 봤거나 문법을 몰랐으면 단어를 다시 배울 까닭이 없다.
  expect([CAUSES.slip, CAUSES.grammar].map((cause) => missed(first, cause))).toEqual([[], []]);
});
