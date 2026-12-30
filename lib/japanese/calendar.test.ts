import { describe, expect, test } from "vitest";
import type { Word } from "@/lib/words/rules";
import { calendarOf, dayName, decksIn } from "./calendar";
import { sampleKanji, sampleWord } from "./fixture";
import { DEFAULT_PLAN, stagesIn, type Stage } from "./pace";
import { DECKS, type Deck, type JlptLevel } from "./rules";

// 한자 30일(하루 6개)과 JLPT. 한자의 앞 두 일차는 N5에도 있는 단어다.
const HEADS = [..."一二三"];
const kanji = Array.from({ length: 30 }, (_, index) => index + 1).flatMap((day) =>
  HEADS.map((each, no) => sampleKanji(`${each}${day}`, { day, no: no + 1, level: day <= 10 ? "N5·N4" : "N3·N2", topic: `주제 ${day}` })));
const fromKanji = kanji.flatMap(({ kanji: head, day, no }) =>
  [1, 2].map((half) => {
    const word = sampleWord((no - 1) * 2 + half, "山[やま]", "산", head, { day });
    return day <= 2 ? { ...word, ja: { ...word.ja!, jlpt: { level: "N5" as const, no: (day - 1) * 6 + (no - 1) * 2 + half } } } : word;
  }));
const jlpt = (level: JlptLevel, count: number, from = 1): Word[] =>
  Array.from({ length: count }, (_, index) => {
    const word = sampleWord(index + 1, "ペン", "펜", "", { day: 90 + Number(level[1]) });
    return { ...word, ja: { ...word.ja!, jlpt: { level, no: from + index } } };
  });
const words = [...fromKanji, ...jlpt("N5", 108, 13), ...jlpt("N4", 120), ...jlpt("N1", 360)];
const NONE = { N5: 0, N4: 0, N3: 0, N2: 0, N1: 0, kanji: 0 };
const only = (deck: Deck, pace: number): Stage[] => [{ deck, pace }];
const sizes = (stages: Stage[]) => {
  const { days, words: placed } = calendarOf(words, kanji, stages);
  return days.map(({ day }) => placed.filter((word) => word.day === day).length);
};

describe("단계마다 날을 나누기", () => {
  test("고른 날수만큼 이어서 놓고, 단어는 한 번씩만 나온다", () => {
    const { days, words: placed } = calendarOf(words, kanji, stagesIn({ N5: 30, N4: 47, N3: 90, N2: 0, N1: 90, kanji: 60 }, DECKS));
    expect(days.map(({ day }) => day)).toEqual(Array.from({ length: days.length }, (_, index) => index + 1));
    expect(Object.entries(Object.groupBy(days, ({ deck }) => deck)).map(([deck, list]) => [deck, list!.length]))
      // N5에서 본 단어를 빼면 한자는 28일치가 남아, 하루씩을 두셋으로 나눈다.
      .toEqual([["N5", 30], ["N4", 47], ["N1", 90], ["kanji", 60]]);
    expect(days[30]).toEqual({ day: 31, deck: "N4", no: 1, topic: "", kanji: 0 });
    expect(placed).toHaveLength(words.length);
    expect(new Set(placed.map(({ word_id }) => word_id)).size).toBe(words.length);
    // 하루하루의 단어 수는 하나 넘게 차이 나지 않는다.
    const each = days.filter(({ deck }) => deck === "N4").map(({ day }) => placed.filter((word) => word.day === day).length);
    expect(Math.max(...each) - Math.min(...each)).toBeLessThanOrEqual(1);
  });

  test("두 단계에 다 있는 단어는 먼저 하는 단계에 나온다", () => {
    const { words: placed, days } = calendarOf(words, kanji, stagesIn({ ...NONE, N5: 30, kanji: 30 }, DECKS));
    const shared = placed.filter(({ ja }) => ja!.kanji && ja!.jlpt);
    expect(shared).toHaveLength(12);
    expect(shared.every(({ day }) => days[day - 1].deck === "N5")).toBe(true);
  });

  test("한자는 원본의 하루를 나누고, 한자마다의 날도 함께 바뀐다", () => {
    const { days, kanji: heads, words: placed } = calendarOf(words, kanji, only("kanji", 90));
    expect(days.slice(0, 4).map(({ topic }) => topic)).toEqual(["주제 1", "주제 1", "주제 1", "주제 2"]);
    expect(days[29 * 3]).toEqual({ day: 88, deck: "kanji", no: 88, topic: "주제 30", kanji: 1 });
    expect(heads.slice(0, 4).map(({ day }) => day)).toEqual([1, 2, 3, 4]);
    for (const { word_id, day, ja } of placed) {
      if (ja!.kanji) expect([word_id, day]).toEqual([word_id, heads.find((each) => each.kanji === ja!.kanji)!.day]);
    }
    expect(sizes(only("kanji", 30))).toEqual(Array.from({ length: 30 }, () => 6));
  });

  test("한자를 30일보다 짧게 하면 원본의 하루하루를 이어 붙인다", () => {
    expect(sizes(only("kanji", 15))).toEqual(Array.from({ length: 15 }, () => 12));
    const { days } = calendarOf(words, kanji, only("kanji", 7));
    expect(days).toHaveLength(7);
    expect(days[0]).toMatchObject({ topic: "주제 1, 주제 2, 주제 3, 주제 4, 주제 5", kanji: 15 });
  });

  test("배울 단어가 없는 한자는 앞의 한자와 같은 날에 둔다", () => {
    const lonely = [...kanji.slice(0, 2), sampleKanji("匁", { day: 1, no: 3 }), sampleKanji(kanji[2].kanji, { day: 1, no: 4 })];
    expect(calendarOf(fromKanji.slice(0, 6), lonely, only("kanji", 90)).kanji.map(({ day }) => day)).toEqual([1, 2, 2, 3]);
  });

  test("단어가 날수보다 적으면 하루에 하나씩이다", () => {
    expect(calendarOf(words.slice(0, 4), kanji, only("N5", 30)).days).toHaveLength(4);
  });

  test("하지 않는 단계의 단어는 0일이다. N5에 든 한자 단어는 N5에 나온다", () => {
    const { words: placed, kanji: heads } = calendarOf(words, kanji, only("N5", 30));
    expect(placed.filter(({ day }) => day > 0)).toHaveLength(120);
    expect(placed.filter(({ day }) => day > 0).slice(0, 2).map(({ ja }) => ja!.kanji)).toEqual(["一1", "一1"]);
    expect(new Set(heads.map(({ day }) => day))).toEqual(new Set([0]));
  });

  test("숨긴 단어는 세지 않는다", () => {
    const hidden = words.map((word) => (word.ja!.jlpt?.level === "N4" ? { ...word, archived: true } : word));
    expect(decksIn(words)).toEqual(["N5", "N4", "N1", "kanji"]);
    expect(decksIn(hidden)).toEqual(["N5", "N1", "kanji"]);
    expect(calendarOf(hidden, kanji, only("N4", 30)).days).toEqual([]);
  });

  test("부르는 이름에는 단계가 들어간다", () => {
    expect(calendarOf(words, kanji, only("N5", 30)).days.slice(2, 3).map(dayName)).toEqual(["N5 3일차"]);
    expect(calendarOf(words, kanji, only("kanji", 30)).days.slice(2, 3).map(dayName)).toEqual(["한자 3일차 주제 3"]);
  });
});

describe("하는 단계", () => {
  test("쉬운 급수부터 하고, 0일이거나 시트에 없는 것은 뺀다", () => {
    expect(stagesIn({ ...NONE, kanji: 60, N3: 90, N5: 30, N1: 90 }, ["N5", "N4", "N3", "kanji"]))
      .toEqual([{ deck: "N5", pace: 30 }, { deck: "N3", pace: 90 }, { deck: "kanji", pace: 60 }]);
  });

  test("고른 것이 시트에 하나도 없으면 있는 것의 첫째를 90일로 한다", () => {
    expect(stagesIn(DEFAULT_PLAN, ["kanji"])).toEqual([{ deck: "kanji", pace: 90 }]);
    expect(stagesIn(DEFAULT_PLAN, [])).toEqual([]);
  });
});
