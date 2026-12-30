import { expect, test } from "vitest";
import { readEntries } from "@/lib/logs/input";
import { isHeard } from "@/lib/logs/rules";
import { wrongNote } from "@/lib/logs/wrong-note";
import { practiceHistoryOf } from "@/lib/practice/history";
import { createRandom } from "@/lib/quiz/random";
import { historyOf } from "@/lib/study/history";
import { sampleLine } from "./fixture";
import {
  answerHeard, heardEntry, heardIdsOf, isDue, itemOf, itemsOf, nextHeard, partStats, scenesOf, setEntries, startHeard, subjectOf,
  type HeardRound,
} from "./heard";
import type { Article, ListenQuestion, Role } from "./rules";

const article = (section: string, roles: readonly Role[], questions: readonly ListenQuestion[] = []): Article => ({
  id: "9-01", book: 9, no: 1, section, unit: "지어낸 교재 / 1강", track: "9-01", title: "지어낸 편", title_ko: "", terms: [], questions,
  lines: roles.map((role, index) => ({ ...sampleLine(index + 1, "A zorp blims.", index * 10, `뜻 ${index + 1}`), role })),
});
const question = (no: number, answer: number, choices: readonly string[] = []): ListenQuestion =>
  ({ line_id: `L9-01-${String(no).padStart(3, "0")}`, choices, answer, also: [], evidence: [], graphic: "", note: "" });

const photo = article("Part 1", ["A", "B", "C", "D", "A", "B"]);
const replies = article("Part 2", ["Q", "A", "B", "C", "Q", "A", "B", "C", "Q", "A"], [question(1, 2), question(5, 0), question(9, 0)]);
const talk = article("Part 3", ["W", "M", "Q", "Q"], [question(3, 1, ["a", "b", "c", "d"]), question(4, 3, ["e", "f", "g", "h"])]);
const run = { session_id: crypto.randomUUID(), scope: "range", device: "android" } as const;
const day = (date: string) => Date.parse(`${date}T10:00:00+09:00`);

test("Part 1은 문장마다 뜻 넷에서 고르고, 틀린 보기는 가까운 문장에서 가져온다", () => {
  for (let seed = 1; seed <= 20; seed += 1) {
    const items = itemsOf(photo, createRandom(seed));
    expect(items).toHaveLength(6);
    for (const { options, answer, from, to } of items) {
      expect([new Set(options).size, options[answer], from]).toEqual([4, `뜻 ${from + 1}`, to]);
    }
    // 같은 사진(A~D)의 문장이 먼저다. 모자라면 다른 사진에서 채운다.
    for (const { options } of items.slice(0, 4)) expect([...options].sort()).toEqual(["뜻 1", "뜻 2", "뜻 3", "뜻 4"]);
    expect(items[5].options).toEqual(expect.arrayContaining(["뜻 5", "뜻 6"]));
  }
  expect(itemsOf(article("Part 1", ["A", "B", "C"]), createRandom(1))).toEqual([]);
});

test("Part 2는 물음부터 C까지 이어서 틀고, 보기 셋이 없는 문제는 내지 않는다", () => {
  expect(itemsOf(replies, createRandom(1)).map(({ from, to, answer }) => [from, to, answer])).toEqual([[0, 3, 2], [4, 7, 0]]);
  expect(heardIdsOf(replies)).toEqual(["L9-01-001", "L9-01-005"]);
  expect(heardIdsOf(talk)).toEqual(["L9-01-003", "L9-01-004"]);
  expect([heardIdsOf(article("표현", ["", ""])), itemsOf(talk, createRandom(1))]).toEqual([[], []]);
});

test("사진에 딸린 문장은 모두 듣고 장면에 맞는 것을 고르고, 틀리면 그 문장만 다시 낸다", () => {
  const scenes = scenesOf(photo);
  // 보기가 둘뿐인 뒤의 사진은 빠진다.
  expect(scenes.map(({ line_id, from, to, answer, scene }) => [line_id, from, to, answer, scene])).toEqual(
    [1, 2, 3, 4].map((no) => [`L9-01-00${no}`, 0, 3, no - 1, `뜻 ${no}`]));
  const twins = { ...photo, lines: photo.lines.map((line, at) => ({ ...line, ko: at < 2 ? "같은 뜻" : line.ko })) };
  expect(scenesOf(twins).map(({ answer }) => answer)).toEqual([2, 3]);
  const item = itemOf(photo, "L9-01-002", createRandom(1))!;
  expect(item).toMatchObject({ scene: "뜻 2", options: ["뜻 1", "뜻 2", "뜻 3", "뜻 4"], again: { scene: "", from: 1, to: 1 } });
  const next = nextHeard(answerHeard(startHeard([item]), 0, 900));
  expect(next.queue).toEqual([item.again]);
  expect(itemOf(photo, "L9-01-005", createRandom(1))).toMatchObject({ scene: "", from: 4, to: 4 });
  expect(itemOf(replies, "L9-01-005", createRandom(1))).toMatchObject({ part: 2, from: 4, to: 7 });
  expect(itemOf(replies, "L9-01-009", createRandom(1))).toBeNull();
});

const solve = (round: HeardRound, right: boolean) => {
  const { answer, options } = round.queue[0];
  return answerHeard(round, right ? answer : (answer + 1) % (options.length || 3), 1500.6);
};

test("답이 둘인 문제는 어느 쪽을 골라도 맞고, 기록에는 둘 다 정답으로 적는다", () => {
  const both = article("Part 2", ["Q", "A", "B", "C"], [{ ...question(1, 1), also: [2] }]);
  const results = [0, 1, 2].map((picked) => answerHeard(startHeard(itemsOf(both, createRandom(1))), picked, 900).answers[0]);
  expect(results.map(({ correct }) => correct)).toEqual([false, true, true]);
  expect(heardEntry(results[2], run, day("2026-12-29"), crypto.randomUUID())).toMatchObject({ word: "B, C", user_answer: "C", correct: true });
});

test("Part 1에서 틀린 문장은 세 문제 뒤에 또 나오고, Part 2는 다시 나오지 않는다", () => {
  let round = startHeard(itemsOf(photo, createRandom(1)));
  const [first] = round.queue;
  round = nextHeard(solve(round, false));
  expect(round.queue.map(({ line_id }) => line_id).indexOf(first.line_id)).toBe(3);
  while (round.phase !== "done") round = nextHeard(solve(round, true));
  expect([round.total, round.answers.length, round.answers.at(-3)]).toMatchObject([6, 7, { attempt: 2, correct: true, ms: 1501 }]);

  round = startHeard(itemsOf(replies, createRandom(1)));
  const wrong = solve(round, false);
  expect([solve(wrong, true), nextHeard(round)]).toEqual([wrong, round]);
  round = nextHeard(solve(nextHeard(wrong), true));
  expect(round).toMatchObject({ phase: "done", queue: [] });
  expect(startHeard([]).phase).toBe("done");
});

test("푼 답은 서버의 검사를 통과하고, 단어의 복습일과 오답노트에는 들어가지 않는다", () => {
  const meaning = answerHeard(startHeard(itemsOf(photo, createRandom(3))), null, 9e9).answers[0];
  const reply = solve(startHeard(itemsOf(replies, createRandom(1))), true).answers[0];
  const now = day("2026-12-29");
  const entries = [
    heardEntry(meaning, run, now, crypto.randomUUID()), heardEntry(reply, run, now, crypto.randomUUID()),
    ...setEntries(3, talk.questions, [1, null], 60_001, run, now, () => crypto.randomUUID()),
  ];
  expect(entries).toMatchObject([
    { q_type: "part1", word: "뜻 1", user_answer: "", correct: false },
    { q_type: "part2", word_id: "L9-01-001", word: "C", user_answer: "C", correct: true, response_ms: 1501 },
    { q_type: "part3", word_id: "L9-01-003", word: "B", user_answer: "B", correct: true, response_ms: 30_001 },
    { q_type: "part3", word_id: "L9-01-004", word: "D", user_answer: "", correct: false },
  ]);
  expect(readEntries(entries)).toEqual({ entries, rejected: [] });
  expect(readEntries([{ ...entries[1], word_id: "A-01-001" }]).rejected).toHaveLength(1);
  expect([wrongNote(entries), historyOf(entries).size, practiceHistoryOf(entries).size]).toEqual([[], 0, 0]);
  expect(partStats(entries)).toEqual([
    { part: 1, solved: 1, wrongs: 1 }, { part: 2, solved: 1, wrongs: 0 }, { part: 3, solved: 2, wrongs: 1 },
  ]);
});

test("틀린 문제는 사흘 뒤부터 다시 풀고, 서로 다른 날에 두 번 맞히면 빠진다", () => {
  const log = (date: string, right: boolean) =>
    heardEntry(solve(startHeard(itemsOf(replies, createRandom(1))), right).answers[0], { ...run, session_id: crypto.randomUUID() }, day(date), crypto.randomUUID());
  const due = (today: string, ...entries: ReturnType<typeof log>[]) => isDue(practiceHistoryOf(entries, isHeard), "L9-01-001", today);
  const missed = log("2026-12-29", false);
  expect([due("2026-12-31", missed), due("2027-01-01", missed)]).toEqual([false, true]);
  const once = log("2027-01-01", true);
  expect([due("2027-01-05", missed, once), due("2027-01-11", missed, once)]).toEqual([false, true]);
  expect(due("2027-03-01", missed, once, log("2027-01-11", true))).toBe(false);
  expect(isDue(new Map(), "L9-01-001", "2027-01-01")).toBe(false);
});

test("Part 3과 4의 내용은 한 번 풀기 전에는 보이지 않는다", () => {
  const set = { ...talk, title_ko: "지어낸 이야기" };
  const solved = practiceHistoryOf(setEntries(3, talk.questions, [0, 0], 1000, run, day("2026-12-29"), () => crypto.randomUUID()), isHeard);
  expect([subjectOf(set, new Map()), subjectOf(set, solved)]).toEqual(["", "지어낸 이야기"]);
  expect(subjectOf({ ...set, section: "Business" }, new Map())).toBe("지어낸 이야기");
});
