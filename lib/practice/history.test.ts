import { describe, expect, test } from "vitest";
import { addDays } from "@/lib/time";
import { guessLog, makeQuestions, practiceLog, sampleQuestion } from "./fixture";
import { CAUSES, causesOf, practiceHistoryOf, solvedOn, type Cause } from "./history";
import { kindStats, missOf } from "./kinds";

const question = sampleQuestion();
/** `x`는 틀림, `o`는 맞힘. 12월 1일부터 며칠 뒤에 풀었는지 함께 적는다. */
const retry = (...tries: [after: number, mark: "o" | "x"][]) =>
  practiceHistoryOf(tries.map(([after, mark], index) =>
    practiceLog(question, addDays("2026-12-01", after), mark === "o", { log_id: `${index}` })),
  ).get(question.question_id)!.retry;

describe("다시 풀 날", () => {
  test("처음에 맞힌 문제는 다시 내지 않는다", () => {
    expect(retry([0, "o"])).toBeNull();
    expect(retry([0, "o"], [9, "o"])).toBeNull();
  });

  test("틀리면 3일 뒤, 다시 맞히면 그날부터 10일 뒤에 내고, 또 맞히면 뺀다", () => {
    expect(retry([0, "x"])).toEqual({ missedOn: "2026-12-01", rights: 0, due: "2026-12-04" });
    expect(retry([0, "x"], [4, "o"])).toEqual({ missedOn: "2026-12-01", rights: 1, due: "2026-12-15" });
    expect(retry([0, "x"], [4, "o"], [14, "o"])).toBeNull();
  });

  test("같은 날에 다시 맞힌 것은 세지 않고, 또 틀리면 처음부터 센다", () => {
    expect(retry([0, "x"], [0, "o"])).toMatchObject({ rights: 0, due: "2026-12-04" });
    expect(retry([0, "x"], [3, "o"], [3, "o"])).toMatchObject({ rights: 1, due: "2026-12-14" });
    expect(retry([0, "x"], [3, "o"], [13, "x"])).toEqual({ missedOn: "2026-12-14", rights: 0, due: "2026-12-17" });
    expect(retry([0, "x"], [3, "o"], [13, "o"], [20, "x"])).toMatchObject({ rights: 0, due: "2026-12-24" });
  });
});

test("기록의 순서가 섞이거나 겹쳐도 같고, 단어의 기록은 보지 않는다", () => {
  const logs = [
    practiceLog(question, "2026-12-01", false), practiceLog(question, "2026-12-04"),
    practiceLog(question, "2026-12-05", true, { word_id: "A-01-001", q_type: "en2ko" }),
  ];
  const history = practiceHistoryOf(logs);
  expect(practiceHistoryOf([...logs, ...logs].reverse())).toEqual(history);
  expect(history.size).toBe(1);
  expect(solvedOn(history, "2026-12-01")).toEqual({ fresh: 1, again: 0 });
  expect(solvedOn(history, "2026-12-04")).toEqual({ fresh: 0, again: 1 });
});

describe("찍었어요", () => {
  const right = practiceLog(question, "2026-12-01", true, { log_id: "a", response_ms: 12_000 });
  const guess = guessLog(question, "2026-12-01", { log_id: "b", response_ms: 99_000 });

  test("같은 시험의 두 줄을 틀린 풀이 하나로 합치고, 순서가 바뀌거나 겹쳐 와도 같다", () => {
    const history = practiceHistoryOf([right, guess]);
    const { tries, retry: again } = history.get(question.question_id)!;
    // 푼 시각과 걸린 시간은 답한 줄의 것이다.
    expect(tries).toEqual([
      { time: Date.parse(right.answered_at), day: "2026-12-01", correct: false, guessed: true, cause: null, ms: 12_000 },
    ]);
    expect(again).toEqual({ missedOn: "2026-12-01", rights: 0, due: "2026-12-04" });
    for (const logs of [[guess, right], [guess, right, guess, right]]) {
      expect(practiceHistoryOf(logs)).toEqual(history);
    }
    expect(solvedOn(history, "2026-12-01")).toEqual({ fresh: 1, again: 0 });
  });

  test("자정을 넘겨 누르거나 시계가 뒤로 가도 답한 날에 한 번 푼 것이다", () => {
    for (const answered_at of ["2026-12-02T00:00:10.000+09:00", "2026-11-30T23:59:00.000+09:00"]) {
      const history = practiceHistoryOf([{ ...guess, answered_at }, right]);
      expect(history.get(question.question_id)!.tries.map(({ day }) => day)).toEqual(["2026-12-01"]);
      expect(solvedOn(history, answered_at.slice(0, 10))).toEqual({ fresh: 0, again: 0 });
    }
  });

  test("찍었다는 줄이 먼저 올라와 혼자 있어도 틀린 것으로 보고, 다른 시험의 답에는 붙지 않는다", () => {
    expect(practiceHistoryOf([guess]).get(question.question_id)!.retry).toMatchObject({ due: "2026-12-04" });
    const later = practiceLog(question, "2026-12-05", true, { log_id: "c" });
    const { tries, retry: again } = practiceHistoryOf([later, guess, right]).get(question.question_id)!;
    expect(tries.map(({ correct }) => correct)).toEqual([false, true]);
    expect(again).toEqual({ missedOn: "2026-12-01", rights: 1, due: "2026-12-15" });
  });

  test("다시 푼 문제를 또 찍으면 처음부터 센다", () => {
    const logs = [
      practiceLog(question, "2026-12-01", false, { log_id: "1" }), practiceLog(question, "2026-12-04", true, { log_id: "2" }),
      practiceLog(question, "2026-12-14", true, { log_id: "3" }),
    ];
    expect(practiceHistoryOf(logs).get(question.question_id)!.retry).toBeNull();
    expect(practiceHistoryOf([...logs, guessLog(question, "2026-12-14")]).get(question.question_id)!.retry)
      .toEqual({ missedOn: "2026-12-14", rights: 0, due: "2026-12-17" });
  });

  test("유형의 약점은 틀린 문제와 똑같이 1로 센다", () => {
    const questions = makeQuestions(6, ["vocab"]);
    const wrong = questions.map((each) => practiceLog(each, "2026-12-01", false, { log_id: each.question_id }));
    const guessed = questions.flatMap((each) => [
      practiceLog(each, "2026-12-01", true, { log_id: each.question_id }), guessLog(each, "2026-12-01", { log_id: `g${each.question_id}` }),
    ]);
    expect(kindStats(questions, practiceHistoryOf(guessed))).toEqual(kindStats(questions, practiceHistoryOf(wrong)));
  });
});

describe("유형의 약점", () => {
  test("맞혔어도 오래 걸리면 반만 맞힌 것으로 센다", () => {
    // 목표 시간(품사 15초, 어휘 30초)의 1.5배까지는 맞힌 것으로 센다.
    expect([missOf("pos", { correct: true, ms: 22_500 }), missOf("pos", { correct: true, ms: 22_501 })]).toEqual([0, 0.5]);
    expect([missOf("vocab", { correct: true, ms: 45_000 }), missOf("pos", { correct: false, ms: 1 })]).toEqual([0, 1]);
  });

  test("많이 틀린 유형만 약하고, 몇 문제만 푼 유형은 약하다고 하지 않는다", () => {
    const questions = makeQuestions(20, ["vocab", "pos", "verb"]);
    const history = practiceHistoryOf(questions
      .filter(({ kind, day }) => kind !== "verb" || day <= 4)
      .map((each) => practiceLog(each, "2026-12-01", each.kind === "vocab" ? each.day % 5 > 0 : each.kind === "pos" ? each.day % 2 > 0 : false)));
    const of = Object.fromEntries(kindStats(questions, history).list.map((each) => [each.kind, each]));
    expect(of.vocab).toMatchObject({ total: 20, solved: 20, wrongs: 4, isWeak: false });
    expect(of.pos).toMatchObject({ wrongs: 10, isWeak: true });
    // 4문제를 모두 틀렸지만 아직 5문제를 풀지 않았다.
    expect(of.verb).toMatchObject({ solved: 4, wrongs: 4, isWeak: false });
    expect(of.link).toMatchObject({ total: 0, solved: 0, isWeak: false });
  });

  test("다시 풀어 맞힌 답은 세지 않고, 최근 30문제가 예전 문제를 밀어낸다", () => {
    const questions = makeQuestions(30, ["vocab", "pos"]);
    const early = questions.filter(({ kind, day }) => kind === "pos" && day <= 6);
    const wrong = early.map((each) => practiceLog(each, "2026-12-01", false));
    const again = early.map((each) => practiceLog(each, "2026-12-05"));
    const rights = questions.filter(({ kind }) => kind === "vocab").map((each) => practiceLog(each, "2026-12-01"));
    const weak = (logs: typeof wrong) =>
      kindStats(questions, practiceHistoryOf(logs)).list.find(({ kind }) => kind === "pos")!;
    expect(weak([...wrong, ...rights]).isWeak).toBe(true);
    expect(weak([...wrong, ...rights, ...again]).weakness).toBe(weak([...wrong, ...rights]).weakness);
  });
});

describe("틀린 까닭 (명세서 5.7)", () => {
  const [question] = makeQuestions(1, ["pos"]);
  const wrong = practiceLog(question, "2026-12-01", false);
  const because = (cause: Cause, minutes: number) => ({
    ...wrong, log_id: crypto.randomUUID(), attempt: 2, user_answer: CAUSES[cause],
    answered_at: `2026-12-01T21:${minutes}:00.000+09:00`,
  });

  test("답한 줄과 합쳐 한 번 푼 것으로 세고, 바꿔 골랐으면 마지막 것을 쓴다", () => {
    const logs = [because("grammar", 30), wrong, because("word", 31)];
    const { tries, retry } = practiceHistoryOf(logs).get(question.question_id)!;
    expect(tries).toMatchObject([{ correct: false, guessed: false, cause: "word" }]);
    expect(retry).toMatchObject({ rights: 0, due: "2026-12-04" });
    expect(causesOf(practiceHistoryOf(logs))).toEqual([{ cause: "word", count: 1 }]);
    expect(causesOf(practiceHistoryOf([wrong]))).toEqual([]);
  });

  test("찍은 문제에 까닭을 남겨도 찍은 것으로 센다", () => {
    const right = { ...wrong, correct: true };
    const guess = { ...because("slip", 29), user_answer: "찍었어요" };
    expect(practiceHistoryOf([right, guess, because("slip", 30)]).get(question.question_id)!.tries)
      .toMatchObject([{ correct: false, guessed: true, cause: "slip" }]);
  });
});
