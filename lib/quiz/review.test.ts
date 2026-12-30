import { describe, expect, test } from "vitest";
import type { Word } from "@/lib/words/rules";
import { createRandom } from "./random";
import { progressOf, reviewOf, runNow } from "./review";
import { choose, giveUp, goOn, retryMissed, startSession, submitTyped, type Session } from "./session";

// 지어낸 단어만 쓴다.
const words = Array.from({ length: 12 }, (_, index): Word => {
  const letters = String.fromCharCode(97 + index).repeat(2);
  return {
    word_id: `A-01-${String(index + 1).padStart(3, "0")}`, book: "A", day: 1, no: index + 1, topic: "",
    word: `fake${letters}`, pos: "명사", meaning: `가짜 뜻 ${letters}`, memo: "", archived: false, updated_at: "",
  };
});

function reply(session: Session, right: boolean, ms = 1000): Session {
  const { type, word, options } = session.question!;
  if (!right) return giveUp(session, ms);
  return type === "type"
    ? submitTyped(session, word.word, ms)
    : choose(session, options.findIndex(({ word_id }) => word_id === word.word_id), ms);
}

/** rights의 차례대로 답한다. 마지막 답을 채점한 화면에서 멈춘다. */
function play(rights: readonly boolean[], count = 8, times: readonly number[] = []): Session {
  let session = startSession(words, words.slice(0, count), 7);
  for (const [index, right] of rights.entries()) {
    session = reply(goOn(session), right, times[index]);
  }
  return session;
}

describe("진행 띠", () => {
  test("맞힌 카드, 틀려서 다시 나올 카드, 안 푼 카드로 나눈다", () => {
    expect(progressOf(startSession(words, words.slice(0, 5), 1))).toEqual({ clean: 0, recovered: 0, returning: 0, fresh: 5 });
    expect(progressOf(play([true, false], 5))).toEqual({ clean: 1, recovered: 0, returning: 1, fresh: 3 });
    // 다음 문제로 넘어가도 답하기 전까지는 남은 수가 그대로다.
    expect(progressOf(goOn(play([true, false], 5)))).toEqual({ clean: 1, recovered: 0, returning: 1, fresh: 3 });
  });

  test("어떻게 풀어도 합이 그대로이고, 끝나면 남은 카드가 없다", () => {
    const random = createRandom(11);
    let session = startSession(words, words.slice(0, 10), 2);
    const missed = new Set<string>();
    while (session.phase !== "done") {
      const right = random.next() < 0.6;
      if (!right) missed.add(session.question!.word.word_id);
      session = reply(session, right);
      const { clean, recovered, returning, fresh } = progressOf(session);
      expect(clean + recovered + returning + fresh).toBe(10);
      session = goOn(session);
    }
    expect(progressOf(session)).toEqual({
      clean: 10 - missed.size, recovered: missed.size, returning: 0, fresh: 0,
    });
  });

  test("틀린 것만 다시는 새 묶음으로 센다", () => {
    let session = play([false, false, true], 6);
    while (session.phase !== "done") session = goOn(session.phase === "ask" ? reply(session, true) : session);
    const again = retryMissed(session);
    expect(progressOf(again)).toEqual({ clean: 0, recovered: 0, returning: 0, fresh: 2 });
  });
});

test("이어서 맞힌 수는 틀리면 0부터 다시 센다", () => {
  expect(runNow(startSession(words, words.slice(0, 5), 1))).toBe(0);
  expect(runNow(play([true, true, true]))).toBe(3);
  expect(runNow(play([true, true, false]))).toBe(0);
  expect(runNow(play([true, false, true, true]))).toBe(2);
});

describe("시험 돌아보기", () => {
  test("첫 시도만 순서대로 늘어놓고, 유형별로 나눈 합은 첫 시도의 수다", () => {
    let session = startSession(words, words.slice(0, 8), 5);
    for (let index = 0; session.phase !== "done"; index += 1) session = goOn(reply(session, index % 3 !== 0));
    const { first, byType } = reviewOf(session);
    const tried = session.answers.filter(({ attempt }) => attempt === 1);
    expect(first).toEqual(tried.map(({ word_id, correct }) => ({ word_id, correct })));
    expect(first).toHaveLength(8);
    expect(byType.reduce((sum, { total }) => sum + total, 0)).toBe(8);
    expect(byType.reduce((sum, { right }) => sum + right, 0)).toBe(tried.filter(({ correct }) => correct).length);
    expect(byType.every(({ total }) => total > 0)).toBe(true);
  });

  test("가장 길게 이어서 맞힌 수와 걸린 시간의 중간값", () => {
    expect(reviewOf(play([true, true, false, true]))).toMatchObject({ longestRun: 2 });
    expect(reviewOf(play([true, true, true], 8, [900, 60_000, 1100])).typicalMs).toBe(1100);
    expect(reviewOf(play([true, true, true, true], 8, [900, 60_000, 1100, 1300])).typicalMs).toBe(1200);
  });

  test("아무것도 풀지 않았으면 비어 있다", () => {
    expect(reviewOf(startSession(words, words.slice(0, 5), 1))).toEqual({ first: [], longestRun: 0, typicalMs: 0, byType: [] });
  });
});
