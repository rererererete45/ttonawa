// 단계마다 정한 날수로 단어를 나눈다 (명세서 6.6). N5를 다 하면 N4로 넘어간다.
import type { Word } from "@/lib/words/rules";
import type { Stage } from "./pace";
import { DECK_NAMES, DECKS, type Deck, type Kanji } from "./rules";

export interface CourseDay {
  /** 커리큘럼 전체에서 몇째 날인가. 단어의 day와 같다. */
  day: number;
  deck: Deck;
  /** 그 단계의 몇 일차인가 */
  no: number;
  /** 그날의 주제. 한자에만 있다. */
  topic: string;
  /** 그날 배우는 한자의 수 */
  kanji: number;
}

export interface Calendar {
  days: readonly CourseDay[];
  /** day를 이 커리큘럼의 날로 바꾼 것. 하지 않는 단계의 단어는 0이고 맨 뒤에 있다. */
  words: readonly Word[];
  kanji: readonly Kanji[];
}

interface Part {
  topic: string;
  words: readonly Word[];
  kanji: readonly Kanji[];
}

/** 화면에 부르는 이름. `N5 3일차`, `한자 3일차 수·시간·위치` */
export const dayName = ({ deck, no, topic }: CourseDay): string => `${DECK_NAMES[deck]} ${no}일차 ${topic}`.trim();

const isKept = ({ archived }: Word) => !archived;
/** 한자 과정에서 배우는 단어인가 */
export const isKanjiWord = ({ ja }: Word): boolean => ja!.kanji !== "";
const isIn = (deck: Deck) => (word: Word): boolean =>
  isKept(word) && (deck === "kanji" ? isKanjiWord(word) : word.ja!.jlpt?.level === deck);

/** 하루치의 한자와 단어. 같은 한자의 단어는 나누지 않는다. */
function splitDay(words: readonly Word[], heads: readonly Kanji[], parts: number): Part[] {
  const most = words.length / parts;
  const units: Word[][] = [[]];
  words.forEach((word, index) => {
    const isSame = index > 0 && words[index - 1].ja!.kanji === word.ja!.kanji;
    if (!isSame && index >= most * units.length && units.length < parts) units.push([]);
    units.at(-1)!.push(word);
  });
  const unitOf = new Map(units.flatMap((unit, at) => unit.map(({ ja }) => [ja!.kanji, at] as const)));
  // 배울 단어가 없는 한자는 앞의 한자와 같은 날에 둔다.
  let last = 0;
  const at = heads.map((each) => (last = unitOf.get(each.kanji) ?? last));
  return units.map((unit, index) => ({
    topic: heads[0]?.topic ?? unit[0].topic, words: unit, kanji: heads.filter((_, no) => at[no] === index),
  }));
}

/** 한자는 원본의 하루하루를 지킨다. 날수가 더 많으면 하루를 고르게 나누고, 더 적으면 이어 붙인다. */
function kanjiParts(words: readonly Word[], kanji: readonly Kanji[], pace: number): Part[] {
  const byDay = Map.groupBy(words, ({ day }) => day);
  const headsByDay = Map.groupBy(kanji, ({ day }) => day);
  const days = [...byDay].sort(([a], [b]) => a - b);
  const startOf = (index: number) => Math.floor((index * pace) / days.length);
  const parts = days.map(([day, list], index) => ({
    at: startOf(index), parts: splitDay(list, headsByDay.get(day) ?? [], Math.max(1, startOf(index + 1) - startOf(index))),
  }));
  if (pace >= days.length) return parts.flatMap((each) => each.parts);
  return [...Map.groupBy(parts, ({ at }) => at).values()].map((list): Part => {
    const all = list.flatMap((each) => each.parts);
    return {
      topic: [...new Set(all.map(({ topic }) => topic))].join(", "),
      words: all.flatMap((part) => part.words), kanji: all.flatMap((part) => part.kanji),
    };
  });
}

/** JLPT는 단어장의 순서대로 고르게 나눈다. 단어가 날수보다 적으면 하루에 하나씩이다. */
function jlptParts(words: readonly Word[], pace: number): Part[] {
  const list = words.toSorted((a, b) => a.ja!.jlpt!.no - b.ja!.jlpt!.no);
  const days = Math.min(pace, list.length);
  const edge = (each: number) => Math.round((each * list.length) / days);
  return Array.from({ length: days }, (_, at) => ({ topic: "", words: list.slice(edge(at), edge(at + 1)), kanji: [] }));
}

/** 두 단계에 다 있는 단어는 먼저 하는 단계에 한 번만 나온다. */
export function calendarOf(words: readonly Word[], kanji: readonly Kanji[], stages: readonly Stage[]): Calendar {
  const days: CourseDay[] = [];
  const placed: Word[] = [];
  const dayOf = new Map<string, number>();
  const chosen = new Set<string>();
  for (const { deck, pace } of stages) {
    const isMine = isIn(deck);
    const list = words.filter((word) => isMine(word) && !chosen.has(word.word_id));
    const parts = deck === "kanji" ? kanjiParts(list, kanji, pace) : jlptParts(list, pace);
    parts.forEach((part, index) => {
      const day = days.length + 1;
      days.push({ day, deck, no: index + 1, topic: part.topic, kanji: part.kanji.length });
      part.kanji.forEach((each) => dayOf.set(each.kanji, day));
      part.words.forEach((word, no) => {
        chosen.add(word.word_id);
        placed.push({ ...word, day, no: no + 1 });
      });
    });
  }
  return {
    days,
    words: [...placed, ...words.filter(({ word_id }) => !chosen.has(word_id)).map((word) => ({ ...word, day: 0 }))],
    kanji: kanji.map((each) => ({ ...each, day: dayOf.get(each.kanji) ?? 0 })),
  };
}

/** 시트에 들어 있어 고를 수 있는 단어장 */
export const decksIn = (words: readonly Word[]): Deck[] => DECKS.filter((deck) => words.some(isIn(deck)));
