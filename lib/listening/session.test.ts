import { expect, test } from "vitest";
import { historyOf } from "@/lib/study/history";
import { wrongNote } from "@/lib/logs/wrong-note";
import { readEntries } from "@/lib/logs/input";
import { isDictation } from "@/lib/logs/rules";
import { practiceHistoryOf } from "@/lib/practice/history";
import { createRandom } from "@/lib/quiz/random";
import { blanksOf } from "./rules";
import { answerLine, chipsOf, nextLine, startDictation, toDictationEntry, type Dictation } from "./session";
import { sampleArticle } from "./fixture";

const { lines } = sampleArticle(
  "The [[zorp]] sleeps.", "Nobody saw it.", "They [[blim up]] the [[old hill]].", "We [[flarn]] daily.", "It was [[quite grebbled]].",
);
const answer = (round: Dictation, right = true) =>
  answerLine(round, blanksOf(round.queue[0].en).map((text) => (right ? text.toUpperCase() : "nope")), 1200.4);
const order = (round: Dictation) => round.queue.map(({ line_id }) => Number(line_id.slice(-3)));

test("빈칸이 있는 줄만 차례로 내고, 틀린 줄은 두 줄 뒤에 다시 낸다", () => {
  let round = startDictation(lines);
  expect([round.total, order(round)]).toEqual([4, [1, 3, 4, 5]]);
  round = nextLine(answer(round, false));
  expect(order(round)).toEqual([3, 4, 1, 5]);
  round = nextLine(answer(nextLine(answer(round))));
  round = answer(round);
  expect(round.answers.at(-1)).toMatchObject({ attempt: 2, correct: true, ms: 1200 });
  round = nextLine(answer(nextLine(round)));
  expect(round).toMatchObject({ phase: "done", queue: [] });
  expect(startDictation([lines[1]]).phase).toBe("done");
});

test("마지막 줄을 틀리면 맞힐 때까지 다시 나오고, 채점한 뒤에 온 답은 받지 않는다", () => {
  const wrong = answer(startDictation([lines[0]]), false);
  expect(answer(wrong)).toBe(wrong);
  const again = nextLine(wrong);
  expect(order(again)).toEqual([1]);
  expect(nextLine(again)).toBe(again);
  expect(nextLine(answer(again)).phase).toBe("done");
});

test("빈칸을 하나라도 비우거나 틀리면 틀린 것이다", () => {
  const round = startDictation([lines[2]]);
  const correct = (...filled: string[]) => answerLine(round, filled, 1).answers[0].correct;
  expect([correct("blim up", "old hill"), correct("blim up"), correct("old hill", "blim up"), correct("", "")])
    .toEqual([true, false, false, false]);
});

test("보기에는 정답이 모두 있고, 겹치지 않으며, 같은 편의 다른 빈칸을 섞는다", () => {
  for (let seed = 1; seed <= 30; seed += 1) {
    const one = chipsOf(lines[0], lines, createRandom(seed));
    expect(one).toContain("zorp");
    expect(one).toHaveLength(4);
    expect(new Set(one).size).toBe(4);
    // 낱말 수가 같은 것이 먼저 들어간다.
    expect(one).toContain("flarn");
    expect(chipsOf(lines[2], lines, createRandom(seed))).toEqual(expect.arrayContaining(["blim up", "old hill", "quite grebbled"]));
  }
});

test("짧은 편이라 보기가 모자라면 같은 책의 다른 편에서 채운다", () => {
  const short = sampleArticle("A [[zorp]] sleeps.").lines;
  expect(chipsOf(short[0], short, createRandom(1))).toEqual(["zorp"]);
  const chips = chipsOf(short[0], short, createRandom(1), lines);
  expect([chips.length, new Set(chips).size, chips.includes("zorp"), chips.includes("flarn")]).toEqual([4, 4, true, true]);
});

test("줄의 첫 낱말이 빈칸이면 보기를 소문자로 시작한다. 가운데의 이름은 그대로 둔다", () => {
  const { lines: each } = sampleArticle("[[Zorping a blim]] is fun.", "They met [[Mr. Grebble]].", '"[[Flarn]] it," he said.', "[[ZBC]] called.");
  const chips = chipsOf(each[0], each, createRandom(1));
  expect(chips.toSorted()).toEqual(["Mr. Grebble", "ZBC", "flarn", "zorping a blim"]);
  expect(answerLine(startDictation(each), ["zorping a blim"], 1).answers[0].correct).toBe(true);
});

test("푼 답은 서버의 검사를 통과하고, 단어의 복습일과 오답노트에는 들어가지 않는다", () => {
  const run = { session_id: crypto.randomUUID(), scope: "range", device: "android" } as const;
  const log = (round: Dictation) => toDictationEntry(round.answers.at(-1)!, run, Date.parse("2026-12-29T01:00:00Z"), crypto.randomUUID());
  const first = answer(startDictation([lines[2]]), false);
  const given = answerLine(startDictation([lines[2]]), ["", ""], 9e9);
  const typed = answerLine(startDictation([lines[2]]), [`a\tb${"x".repeat(600)}`, "c"], -5);
  const entries = [log(first), log(answer(nextLine(first))), log(given), log(typed)];
  expect(entries[0]).toMatchObject({ word_id: "L9-01-003", word: "blim up / old hill", q_type: "dictation", attempt: 1, correct: false, user_answer: "nope / nope", grade: null });
  expect(entries[2].user_answer).toBe("");
  expect(readEntries(entries)).toEqual({ entries, rejected: [] });
  expect(wrongNote(entries)).toEqual([]);
  expect(historyOf(entries).size).toBe(0);
  expect(practiceHistoryOf(entries).size).toBe(0);
  expect(practiceHistoryOf(entries, isDictation).get("L9-01-003")).toMatchObject({ retry: { missedOn: "2026-12-29", rights: 0 } });
});

test("번호와 유형이 서로 맞지 않는 기록은 받지 않는다", () => {
  const run = { session_id: crypto.randomUUID(), scope: "range", device: "mac" } as const;
  const entry = toDictationEntry(answer(startDictation([lines[0]])).answers[0], run, 0, crypto.randomUUID());
  expect(readEntries([{ ...entry, word_id: "A-01-001" }]).rejected).toHaveLength(1);
  expect(readEntries([{ ...entry, q_type: "part5" }]).rejected).toHaveLength(1);
});
