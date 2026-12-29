// 보기를 만들고 쓴 답을 채점한다 (명세서 5.2).
import { letters, posParts, sensesOf, spellingOf } from "@/lib/words/compare";
import { placesOf, seenIn } from "@/lib/words/places";
import type { Place, Word } from "@/lib/words/rules";
import { shuffle, type Random } from "./random";

export const OPTION_COUNT = 4;

const intersects = <T>(a: ReadonlySet<T>, b: ReadonlySet<T>): boolean => {
  for (const each of a) if (b.has(each)) return true;
  return false;
};

interface Entry {
  word: Word;
  senses: ReadonlySet<string>;
  pos: ReadonlySet<string>;
  spelling: string;
}

/** 비교할 내용을 미리 나눠 둔 단어장. 여러 책에 있는 단어는 책과 Day마다 들어 있다. */
export interface Pool {
  entries: ReadonlyMap<string, Entry>;
  byBook: ReadonlyMap<string, readonly Entry[]>;
  byDay: ReadonlyMap<string, readonly Entry[]>;
  bySpelling: ReadonlyMap<string, readonly Entry[]>;
}

const dayKey = ({ book, day }: Pick<Place, "book" | "day">) => `${book}-${day}`;

function groupBy(entries: readonly Entry[], keyOf: (place: Place) => string) {
  const groups = new Map<string, Entry[]>();
  for (const entry of entries) {
    for (const key of new Set(placesOf(entry.word).map(keyOf))) {
      const group = groups.get(key);
      if (group) group.push(entry);
      else groups.set(key, [entry]);
    }
  }
  return groups;
}

/** chosen은 시험에 낼 단어다. 고른 책에서 본 뜻이 전체 단어장의 것과 다를 수 있어 바꿔 넣는다. */
export function createPool(words: readonly Word[], chosen: readonly Word[] = []): Pool {
  const seen = new Map(chosen.map((word) => [word.word_id, word]));
  const entries = words.map((each): Entry => {
    const word = seen.get(each.word_id) ?? each;
    const places = placesOf(word);
    return {
      word,
      // 다른 책의 뜻과도 겹치지 않아야 보기의 정답이 하나다.
      senses: new Set(places.flatMap(({ meaning }) => [...sensesOf(meaning)])),
      pos: new Set(places.flatMap(({ pos }) => posParts(pos))),
      spelling: spellingOf(word.word),
    };
  });
  return {
    entries: new Map(entries.map((entry) => [entry.word.word_id, entry])),
    byBook: groupBy(entries, ({ book }) => book),
    byDay: groupBy(entries, dayKey),
    bySpelling: Map.groupBy(entries, (entry) => entry.spelling),
  };
}

/**
 * 정답을 섞은 보기 4개. 가까운 단어부터 찾고, 모자랄 때만 다음 묶음으로 넘어간다.
 * 정답과도, 보기끼리도 뜻이나 철자가 겹치지 않는다. 보관한 단어는 쓰지 않는다.
 */
export function makeOptions(pool: Pool, answer: Word, random: Random): Word[] {
  const target = pool.entries.get(answer.word_id)!;
  const book = pool.byBook.get(answer.book) ?? [];
  const samePos = (entry: Entry) => intersects(entry.pos, target.pos);
  const others = () => [...pool.entries.values()].filter(({ word }) => word.book !== answer.book);
  const groups: (() => readonly Entry[])[] = [
    () => (pool.byDay.get(dayKey(answer)) ?? []).filter(samePos),
    () => book.filter(samePos),
    () => book,
    () => others().filter(samePos),
    others,
  ];

  const chosen = [target];
  for (const group of groups) {
    for (const entry of shuffle(group(), random)) {
      if (chosen.length === OPTION_COUNT) break;
      if (entry.word.archived) continue;
      const clashes = chosen.some(
        (each) => each.spelling === entry.spelling || intersects(each.senses, entry.senses),
      );
      if (!clashes) chosen.push(entry);
    }
    if (chosen.length === OPTION_COUNT) break;
  }
  // 책마다 뜻을 적는 투가 달라, 섞이면 투만 보고 답을 고를 수 있다. 정답과 같은 책에 있으면 그 책의 뜻으로 낸다.
  return shuffle(chosen.map(({ word }) => (word === target.word ? word : seenIn(word, [answer.book]))), random);
}

/** 기호나 A, B 자리가 든 표현은 쓰기로 내지 않는다. 기존 암기장의 규칙이다 (명세서 3.2). */
export const isTypeable = ({ word }: Word): boolean =>
  /^[A-Za-z][A-Za-z' -]*$/.test(word) && !/\b(A|B)\b/.test(word);

export type Verdict = "right" | "wrong" | "other_word" | "not_english";

/**
 * 쓰기 채점. 문제에는 뜻과 품사만 보이므로, 적은 단어가 단어장에 있고
 * 뜻이 하나라도 겹치면서 품사도 겹치면 문제만 보고는 가릴 수 없는 다른 단어로 본다.
 * 단어장에 그 철자가 그대로 있어야 하므로 오타는 여기에 들지 않는다.
 */
export function judgeTyped(pool: Pool, answer: Word, typed: string): Verdict {
  // 한글 입력 상태로 잘못 친 것은 오답이 아니다.
  if (/\p{Script=Hangul}/u.test(typed) || letters(typed) === "") return "not_english";
  const target = pool.entries.get(answer.word_id)!;
  if (letters(typed) === target.spelling) return "right";
  const sameMeaning = (pool.bySpelling.get(letters(typed)) ?? []).some(
    (entry) =>
      intersects(entry.senses, target.senses) &&
      // 내 단어는 품사를 비워 둘 수 있다. 그러면 뜻만 본다.
      (entry.pos.size === 0 || target.pos.size === 0 || intersects(entry.pos, target.pos)),
  );
  return sameMeaning ? "other_word" : "wrong";
}
