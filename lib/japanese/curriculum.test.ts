import { describe, expect, test } from "vitest";
import { sampleLog } from "@/lib/logs/fixture";
import type { LogEntry } from "@/lib/logs/rules";
import { historyOf } from "@/lib/study/history";
import { proofOn } from "@/lib/study/proof";
import { topicsByDay } from "@/lib/words/view";
import type { Word } from "@/lib/words/rules";
import { curriculumOf, planJapanese, todaysUnits, unitsOf } from "./curriculum";
import { sampleKanji, sampleWord } from "./fixture";
import type { Pace } from "./pace";

// 하루 20개씩 4일치. 한자 하나에 낱말이 둘이다.
const HEADS = [..."一二三四五六七八九十"];
const words = [1, 2, 3, 4].flatMap((day) =>
  Array.from({ length: 20 }, (_, index) => sampleWord(index + 1, `山[やま]`, `뜻 ${day}-${index}`, HEADS[index >> 1], { day })));
const kanji = [1, 2, 3, 4].flatMap((day) => HEADS.map((each, no) => sampleKanji(`${each}${day}`, { day, no: no + 1, topic: `주제 ${day}` })));
const TODAY = "2026-12-28";
const log = ({ word_id, word }: Word, day: string, changes: Partial<LogEntry> = {}) =>
  sampleLog({ word_id, word, q_type: "ja_read", answered_at: `${day}T09:00:00.000+09:00`, grade: 4, ...changes });
const plan = (logs: LogEntry[], pace: Pace = 30, today = TODAY) => {
  const history = historyOf(logs);
  return planJapanese({ words, topics: topicsByDay(words), history, today, pace, proof: proofOn(logs, history, today) });
};
const freshIn = ({ waiting }: ReturnType<typeof plan>) => waiting.filter(({ reason }) => reason.kind === "new").map(({ word }) => word.day);

describe("하루치", () => {
  test("30일이면 한 일차가 하루치이고, 60일과 90일이면 둘과 셋으로 나눈다. 한자 하나의 낱말은 나누지 않는다", () => {
    expect(unitsOf(words, 30).map(({ day, words: list }) => [day, list.length])).toEqual([[1, 20], [2, 20], [3, 20], [4, 20]]);
    expect(unitsOf(words, 60).slice(0, 3).map(({ day, part, words: list }) => [day, part, list.length])).toEqual([[1, 1, 10], [1, 2, 10], [2, 1, 10]]);
    const thirds = unitsOf(words, 90).slice(0, 3);
    expect(thirds.map(({ words: list }) => list.length)).toEqual([8, 6, 6]);
    expect(thirds.every(({ words: list }) => list.length % 2 === 0)).toBe(true);
  });

  test("하던 것을 먼저 끝내고, 남은 것이 반도 안 되면 다음 일차까지 본다", () => {
    const units = unitsOf(words, 30);
    const days = (count: number, day = "2026-12-27") =>
      todaysUnits(units, historyOf(words.slice(0, count).map((word) => log(word, day))), TODAY).map((unit) => unit.day);
    expect([days(0), days(5), days(12), days(20), days(80)]).toEqual([[1], [1], [1, 2], [2], []]);
    // 오늘 푼 것은 오늘 몫이다. 풀수록 다음 일차가 끼어들지 않는다.
    expect(days(15, TODAY)).toEqual([1]);
  });
});

describe("오늘의 추천", () => {
  test("커리큘럼의 순서대로 내고, 다 외우면 끝난다", () => {
    expect(plan([])).toMatchObject({ goal: 20, done: 0, left: 20, fresh: "all" });
    expect(new Set(freshIn(plan([])))).toEqual(new Set([1]));
    expect(plan([]).picks.map(({ word }) => word.no)).toEqual(Array.from({ length: 20 }, (_, index) => index + 1));
    const half = plan(words.slice(0, 8).map((word) => log(word, TODAY)));
    expect(half).toMatchObject({ goal: 20, done: 8, left: 12 });
    const all = plan(words.slice(0, 20).map((word) => log(word, TODAY)));
    expect(all).toMatchObject({ goal: 20, done: 20, left: 0 });
    // 더 풀면 다음 일차가 이어진다.
    expect(new Set(all.picks.map(({ word }) => word.day))).toEqual(new Set([2]));
  });

  test("다른 일차를 먼저 풀어도 오늘 볼 일차는 그대로 남는다", () => {
    expect(plan(words.slice(60, 70).map((word) => log(word, TODAY)))).toMatchObject({ goal: 30, done: 10, left: 20 });
  });

  test("약한 주제가 있어도 순서를 바꾸지 않는다", () => {
    const logs = words.slice(0, 20).map((word) => log(word, "2026-12-27"));
    const missed = words.slice(60, 64).map((word) => log(word, "2026-12-27", { correct: false, grade: 1 }));
    expect(new Set(freshIn(plan([...logs, ...missed])))).toEqual(new Set([2]));
  });

  test("읽기를 맞히지 못한 낱말은 몫에 남는다", () => {
    const [word] = words;
    const logs = [log(word, TODAY, { correct: false, grade: 1 }), log(word, TODAY, { attempt: 2, q_type: "ja2ko", answered_at: `${TODAY}T09:05:00.000+09:00` })];
    expect(plan(logs)).toMatchObject({ goal: 20, done: 0, left: 20 });
  });
});

test("지도는 일차마다 본 수와 끝나는 날을 알려 준다", () => {
  const history = historyOf(words.slice(0, 20).map((word) => log(word, "2026-12-27")));
  const course = curriculumOf(words, kanji, history, TODAY, 30);
  expect(course.days[0]).toEqual({ day: 1, topic: "주제 1", level: "N5·N4", kanji: 10, words: 20, seen: 20 });
  expect([course.now, course.lastDay]).toEqual([[2], "2026-12-30"]);
  expect(curriculumOf(words, kanji, history, TODAY, 60).lastDay).toBe("2027-01-02");
  const done = historyOf(words.map((word) => log(word, "2026-12-27")));
  expect(curriculumOf(words, kanji, done, TODAY, 30)).toMatchObject({ now: [], lastDay: null });
});
