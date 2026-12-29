import { describe, expect, test } from "vitest";
import { addDays } from "@/lib/time";
import { makeQuestions, practiceLog, sampleQuestion } from "./fixture";
import { practiceHistoryOf, solvedOn } from "./history";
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

describe("유형의 약점", () => {
  test("맞혔어도 오래 걸리면 반만 맞힌 것으로 센다", () => {
    expect([missOf("pos", { correct: true, ms: 40_000 }), missOf("pos", { correct: true, ms: 40_001 })]).toEqual([0, 0.5]);
    expect([missOf("part7", { correct: true, ms: 50_000 }), missOf("pos", { correct: false, ms: 1 })]).toEqual([0, 1]);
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
