// 단어끼리 뜻과 철자를 비교하고 보기를 만든다 (명세서 5.2).
import type { Word } from "@/lib/words/rules";
import { shuffle, type Random } from "./random";

export const OPTION_COUNT = 4;

/**
 * 뜻은 괄호 안을 지우고 쉼표로 나눠 비교한다. 띄어쓰기만 다른 뜻은 같은 뜻이다.
 * 원본에는 쌍반점(;)으로 나눈 뜻도 있어 함께 나눈다.
 */
export function sensesOf(meaning: string): Set<string> {
  const split = (text: string) =>
    text.split(/[,，;]/).map((part) => part.replace(/\s+/g, "")).filter(Boolean);
  const text = meaning.normalize("NFC");
  const senses = split(text.replace(/\([^)]*\)/g, ""));
  // 뜻 전체가 괄호 안에 있으면 지우지 않고 비교한다.
  return new Set(senses.length > 0 ? senses : split(text));
}

/** 철자 비교와 쓰기 채점에 쓴다. 대소문자, 띄어쓰기, 기호는 보지 않는다. */
export const letters = (text: string): string =>
  text.toLowerCase().replace(/\([^)]*\)/g, "").replace(/[^a-z]/g, "");

/** 영문자가 없는 내 단어는 적은 그대로 비교한다. */
const spelling = (word: string) => letters(word) || word.normalize("NFC").trim();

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

/** 비교할 내용을 미리 나눠 둔 단어장 */
export interface Pool {
  entries: ReadonlyMap<string, Entry>;
  byBook: ReadonlyMap<string, readonly Entry[]>;
  byDay: ReadonlyMap<string, readonly Entry[]>;
  bySpelling: ReadonlyMap<string, readonly Entry[]>;
}

const dayKey = ({ book, day }: Word) => `${book}-${day}`;

export function createPool(words: readonly Word[]): Pool {
  const entries = words.map((word): Entry => ({
    word,
    senses: sensesOf(word.meaning),
    pos: new Set(word.pos.split(",").map((part) => part.trim()).filter(Boolean)),
    spelling: spelling(word.word),
  }));
  return {
    entries: new Map(entries.map((entry) => [entry.word.word_id, entry])),
    byBook: Map.groupBy(entries, ({ word }) => word.book),
    byDay: Map.groupBy(entries, ({ word }) => dayKey(word)),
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
  return shuffle(chosen.map(({ word }) => word), random);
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
