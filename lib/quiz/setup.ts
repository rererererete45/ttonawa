// 시험 범위: 책, Day, 문제 수
import { placesOf, seenAt } from "@/lib/words/places";
import type { Book, Word } from "@/lib/words/rules";
import { isEnglishBook, sortBooks } from "@/lib/words/view";

export interface Setup {
  books: readonly Book[];
  from: number;
  to: number;
  /** 0이면 전체 */
  count: number;
}

export const COUNTS = [10, 20, 30, 50, 0];
export const DEFAULT_SETUP: Setup = { books: ["A"], from: 1, to: 1, count: 20 };
export const JAPANESE_SETUP: Setup = { ...DEFAULT_SETUP, books: ["J"] };

/** 저장해 둔 지난 범위. 모양이 다르면 기본값을 쓴다. */
export function parseSetup(text: string | null, days: readonly number[], standard = DEFAULT_SETUP): Setup {
  let saved: Partial<Record<keyof Setup, unknown>> | null;
  try {
    saved = JSON.parse(text ?? "null") as typeof saved;
  } catch {
    saved = null;
  }
  const { books, from, to, count } = saved ?? {};
  // 일본어는 책을 고르지 않는다.
  const known = standard === JAPANESE_SETUP
    ? standard.books
    : Array.isArray(books) ? sortBooks(books.filter(isEnglishBook)) : [];
  const isDay = (day: unknown): day is number => days.includes(day as number);
  return isDay(from) && isDay(to) && from <= to && COUNTS.includes(count as number)
    ? { books: known, from, to, count: count as number }
    : standard;
}

/**
 * 내 단어장에는 Day가 없어 Day 범위와 관계없이 모두 들어간다. 보관한 단어는 뺀다.
 * 여러 책에 있는 단어는 한 번만 넣고, 고른 책의 뜻으로 낸다.
 */
export function wordsInRange(words: readonly Word[], { books, from, to }: Setup): Word[] {
  return words.flatMap((word) => {
    const place = placesOf(word).find(
      ({ book, day }) => books.includes(book) && (book === "D" || (day >= from && day <= to)),
    );
    return place && !word.archived ? [seenAt(word, place)] : [];
  });
}
