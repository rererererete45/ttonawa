// 단어의 모양과 키 규칙 (명세서 3장, 8장). 화면에서도 쓸 수 있게 서버 코드를 넣지 않는다.

/** A 기본, B 800점, C 900점, D 내 단어장 */
export type Book = "A" | "B" | "C" | "D";

export interface Word {
  word_id: string;
  book: Book;
  day: number;
  no: number;
  topic: string;
  word: string;
  pos: string;
  meaning: string;
  memo: string;
  archived: boolean;
  updated_at: string;
}

export type WordKey = Pick<Word, "book" | "day" | "no">;

/** 예: A책 Day 1의 1번은 `A-01-001` */
export function formatWordId({ book, day, no }: WordKey): string {
  return `${book}-${String(day).padStart(2, "0")}-${String(no).padStart(3, "0")}`;
}

/** 형식이 다르면 null */
export function parseWordId(id: string): WordKey | null {
  const match = /^([ABCD])-(\d{2})-(\d{3,6})$/.exec(id);
  if (!match) return null;
  const key = { book: match[1] as Book, day: Number(match[2]), no: Number(match[3]) };
  return key.no >= 1 && formatWordId(key) === id ? key : null;
}
