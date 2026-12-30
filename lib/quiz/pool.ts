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

export interface Entry {
  word: Word;
  senses: ReadonlySet<string>;
  /** 뜻에 쓰인 말의 앞 두 글자. 철자가 비슷한 단어끼리 뜻까지 비슷한지 거를 때 쓴다. */
  stems: ReadonlySet<string>;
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
    const text = places.map(({ meaning }) => meaning.replace(/\([^)]*\)/g, " ")).join(" ");
    return {
      word,
      stems: new Set(text.match(/[가-힣]{2,}/g)?.map((each) => each.slice(0, 2))),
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

/** 글자를 넣고 빼고 바꿔 한 낱말을 다른 낱말로 만드는 데 드는 수 */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, at) => at);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length];
}

const ALIKE_LEAST = 5;
const ALIKE_RATE = 0.4;

/** 철자가 비슷해 헷갈리기 쉬운가. respective와 respectful, affect와 effect */
export function looksAlike(a: string, b: string): boolean {
  if (a === b || Math.min(a.length, b.length) < ALIKE_LEAST) return false;
  const most = Math.floor(Math.max(a.length, b.length) * ALIKE_RATE);
  if (Math.abs(a.length - b.length) > most) return false;
  // 앞이나 뒤가 같은 것만 눈에 비슷해 보인다.
  if (a.slice(0, 3) !== b.slice(0, 3) && a.slice(-4) !== b.slice(-4)) return false;
  return distance(a, b) <= most;
}

/** 헷갈렸던 단어를 보기에 다시 넣는 수 */
const CONFUSED_MOST = 2;

type Group = { most: number; list: () => readonly Entry[] };

/** 묶음의 순서대로 채우고, 모자랄 때만 다음 묶음으로 넘어간다. 정답과도, 보기끼리도 뜻이나 철자가 겹치지 않는다. */
function fill(target: Entry, count: number, groups: readonly Group[], random: Random): Entry[] {
  const chosen: Entry[] = [];
  for (const { most, list } of groups) {
    let added = 0;
    for (const entry of shuffle(list(), random)) {
      if (chosen.length === count || added === most) break;
      if (entry.word.archived) continue;
      const clashes = [target, ...chosen].some(
        (each) => each.spelling === entry.spelling || intersects(each.senses, entry.senses),
      );
      if (clashes) continue;
      chosen.push(entry);
      added += 1;
    }
    if (chosen.length === count) break;
  }
  return chosen;
}

/**
 * 정답을 섞은 보기 4개. 전에 이 단어와 헷갈려 골랐던 단어, 철자가 비슷한 단어 하나, 가까운 단어 순서로 채운다.
 * 보관한 단어는 쓰지 않는다.
 */
export function makeOptions(pool: Pool, answer: Word, random: Random, confused: readonly string[] = []): Word[] {
  const target = pool.entries.get(answer.word_id)!;
  const book = pool.byBook.get(answer.book) ?? [];
  const samePos = (entry: Entry) => intersects(entry.pos, target.pos);
  const others = () => [...pool.entries.values()].filter(({ word }) => word.book !== answer.book);
  const wrong = fill(target, OPTION_COUNT - 1, [
    { most: CONFUSED_MOST, list: () => confused.flatMap((id) => pool.entries.get(id) ?? []) },
    {
      most: 1,
      // originally와 initially처럼 뜻도 비슷하면 답이 둘로 보일 수 있다.
      list: () => book.filter((entry) =>
        samePos(entry) && looksAlike(entry.spelling, target.spelling) && !intersects(entry.stems, target.stems)),
    },
    { most: OPTION_COUNT, list: () => (pool.byDay.get(dayKey(answer)) ?? []).filter(samePos) },
    { most: OPTION_COUNT, list: () => book.filter(samePos) },
    { most: OPTION_COUNT, list: () => book },
    { most: OPTION_COUNT, list: () => others().filter(samePos) },
    { most: OPTION_COUNT, list: others },
  ], random);
  // 책마다 뜻을 적는 투가 달라, 섞이면 투만 보고 답을 고를 수 있다. 정답과 같은 책에 있으면 그 책의 뜻으로 낸다.
  return shuffle([target, ...wrong].map(({ word }) => (word === target.word ? word : seenIn(word, [answer.book]))), random);
}

/**
 * 정답이 없는 보기 4개. "보기에 없어요"가 답이다. 비슷한 뜻이 섞이면 그것이 답으로 보일 수 있어, 헷갈렸던 단어와
 * 철자가 비슷한 단어 다음에는 주제가 다른 Day에서만 고른다. 뜻에 같은 말이 든 단어도 뺀다. 모자라면 null이다.
 */
export function makeTrap(pool: Pool, answer: Word, random: Random, confused: readonly string[] = []): Word[] | null {
  const target = pool.entries.get(answer.word_id)!;
  const sameDay = new Set(pool.byDay.get(dayKey(answer)));
  const isFar = (entry: Entry) =>
    !sameDay.has(entry) && !intersects(entry.stems, target.stems) && intersects(entry.pos, target.pos);
  const book = (pool.byBook.get(answer.book) ?? []).filter(isFar);
  const wrong = fill(target, OPTION_COUNT, [
    { most: 1, list: () => confused.flatMap((id) => pool.entries.get(id) ?? []).filter(isFar) },
    { most: CONFUSED_MOST, list: () => book.filter((entry) => looksAlike(entry.spelling, target.spelling)) },
    { most: OPTION_COUNT, list: () => book },
  ], random);
  return wrong.length === OPTION_COUNT ? wrong.map(({ word }) => seenIn(word, [answer.book])) : null;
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
