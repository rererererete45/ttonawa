import { describe, expect, test } from "vitest";
import { sampleLog } from "@/lib/logs/fixture";
import type { LogEntry } from "@/lib/logs/rules";
import { historyOf } from "@/lib/study/history";
import { proofOn } from "@/lib/study/proof";
import type { Word } from "@/lib/words/rules";
import { calendarOf } from "./calendar";
import { curriculumOf, mostReviews, paceToEnd, planJapanese, todaysUnits, unitsOf } from "./curriculum";
import { sampleKanji, sampleWord } from "./fixture";

// 한자를 하루 20개씩 4일치. 한자 하나에 낱말이 둘이다. 8일과 12일로 하면 하루를 둘과 셋으로 나눈다.
const HEADS = [..."一二三四五六七八九十"];
const words = [1, 2, 3, 4].flatMap((day) =>
  Array.from({ length: 20 }, (_, index) => sampleWord(index + 1, `山[やま]`, `뜻 ${day}-${index}`, `${HEADS[index >> 1]}${day}`, { day })));
const kanji = [1, 2, 3, 4].flatMap((day) => HEADS.map((each, no) => sampleKanji(`${each}${day}`, { day, no: no + 1, topic: `주제 ${day}` })));
const calendar = (pace: number) => calendarOf(words, kanji, [{ deck: "kanji", pace }]);
const TODAY = "2026-12-28";
const log = ({ word_id, word }: Word, day: string, changes: Partial<LogEntry> = {}) =>
  sampleLog({ word_id, word, q_type: "ja_read", answered_at: `${day}T09:00:00.000+09:00`, grade: 4, ...changes });
const plan = (logs: LogEntry[], pace = 4, today = TODAY) => {
  const history = historyOf(logs);
  return planJapanese({ words: calendar(pace).words, topics: new Map(), history, today, proof: proofOn(logs, history, today) });
};
const freshIn = ({ waiting }: ReturnType<typeof plan>) => waiting.filter(({ reason }) => reason.kind === "new").map(({ word }) => word.day);

describe("하루치", () => {
  test("날수를 늘리면 하루치를 둘과 셋으로 나눈다. 한자 하나의 낱말은 나누지 않는다", () => {
    const sizes = (pace: number) => unitsOf(calendar(pace).words).map(({ day, words: list }) => [day, list.length]);
    expect(sizes(4)).toEqual([[1, 20], [2, 20], [3, 20], [4, 20]]);
    // 나눈 하루하루가 새 일차가 된다.
    expect(sizes(8)).toEqual([1, 2, 3, 4, 5, 6, 7, 8].map((day) => [day, 10]));
    const thirds = unitsOf(calendar(12).words).slice(0, 3);
    expect(thirds.map(({ words: list }) => list.length)).toEqual([8, 6, 6]);
    expect(thirds.every(({ words: list }) => list.length % 2 === 0)).toBe(true);
  });

  test("하던 것을 먼저 끝내고, 남은 것이 반도 안 되면 다음 일차까지 본다", () => {
    const units = unitsOf(calendar(4).words);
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

  test("쉬었다 돌아와도 하루에 보는 복습은 새 낱말의 열 배까지다", () => {
    const old = Array.from({ length: 500 }, (_, index) => sampleWord(index + 1, "山[やま]", `전에 본 뜻 ${index}`, "山", { day: 0 }));
    const logs = old.map((word) => log(word, "2026-12-01"));
    const history = historyOf(logs);
    const back = planJapanese({
      words: [...calendar(4).words, ...old], topics: new Map(), history, today: TODAY, proof: proofOn(logs, history, TODAY),
    });
    // 밀린 것이 너무 많으면 새 낱말은 내지 않는다.
    expect(back).toMatchObject({ goal: 200, fresh: "none" });
    expect([10, 20, 110].map(mostReviews)).toEqual([150, 200, 400]);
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
  const course = (pace: number, seen = history) => curriculumOf(calendar(pace).words, calendar(pace).days, seen, TODAY);
  expect(course(4).days[0]).toEqual({ day: 1, topic: "주제 1", deck: "kanji", no: 1, kanji: 10, words: 20, seen: 20 });
  expect([course(4).now, course(4).lastDay]).toEqual([[2], "2026-12-30"]);
  // 날수를 바꿔도 하던 자리에서 이어진다. 끝낸 하루는 이틀이 된다.
  expect(course(8).days.map(({ seen, words: all }) => seen === all).indexOf(false)).toBe(2);
  expect([course(8).now, course(8).lastDay]).toEqual([[3], "2027-01-02"]);
  const done = historyOf(words.map((word) => log(word, "2026-12-27")));
  expect(course(4, done)).toMatchObject({ now: [], lastDay: null });
});

describe("단계", () => {
  // N5 40개, N4 60개, N3 90개
  const jlpt = ([["N5", 40], ["N4", 60], ["N3", 90]] as const).flatMap(([level, count]) =>
    Array.from({ length: count }, (_, index) => {
      const word = sampleWord(index + 1, "ペン", "펜", "", { day: 90 + Number(level[1]) });
      return { ...word, ja: { ...word.ja!, jlpt: { level, no: index + 1 } } };
    }));
  const course = (paces: readonly [number, number, number], seen: number, day = "2026-12-27") => {
    const { words: placed, days } = calendarOf(jlpt, [], (["N5", "N4", "N3"] as const).map((deck, index) => ({ deck, pace: paces[index] })));
    return curriculumOf(placed, days, historyOf(jlpt.slice(0, seen).map((word) => log(word, day))), TODAY);
  };
  const datesOf = ({ stages }: ReturnType<typeof course>) => stages.map(({ deck, from, until, finished }) => [deck, from, until, finished]);

  test("앞 단계가 끝난 다음 날 다음 단계가 시작된다", () => {
    expect(datesOf(course([10, 20, 30], 0))).toEqual([
      ["N5", "2026-12-28", "2027-01-06", 0], ["N4", "2027-01-07", "2027-01-26", 0], ["N3", "2027-01-27", "2027-02-25", 0],
    ]);
    // 이틀치를 어제까지 봤으면 이틀 당겨진다. 다 본 단계에는 날짜가 없다.
    expect(datesOf(course([10, 20, 30], 8))[0]).toEqual(["N5", "2026-12-28", "2027-01-04", 2]);
    expect(datesOf(course([10, 20, 30], 40))[0]).toEqual(["N5", null, null, 10]);
    expect(datesOf(course([10, 20, 30], 40))[1]).toEqual(["N4", "2026-12-28", "2027-01-16", 0]);
    expect(course([10, 20, 30], 190)).toMatchObject({ now: [], lastDay: null });
  });

  test("끝나는 날을 고르면 그날에 끝나는 날수를 찾는다", () => {
    const pick = (seen: number, at: number, date: string) => {
      const stageWith = (pace: number) => course([0, 1, 2].map((index) => (index === at ? pace : 20)) as [number, number, number], seen).stages[at];
      const pace = paceToEnd(stageWith(20), date, stageWith);
      return [pace, stageWith(pace).until];
    };
    expect(pick(0, 0, "2027-01-10")).toEqual([14, "2027-01-10"]);
    // 아직 시작하지 않은 단계는 시작하는 날부터 센다.
    expect(pick(0, 1, "2027-01-31")).toEqual([15, "2027-01-31"]);
    // 반을 봤으면 남은 반을 남은 날에 나눈다.
    expect(pick(20, 0, "2027-01-06")).toEqual([20, "2027-01-06"]);
    expect(pick(20, 0, "2027-01-02")[1]).toBe("2027-01-02");
    // 너무 짧으면 가장 짧은 날수로 한다.
    expect(pick(0, 0, "2026-12-29")).toEqual([7, "2027-01-03"]);
  });
});
