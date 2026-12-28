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

/** 시트에 있지만 읽지 못해 뺀 행 */
export interface SkippedRow {
  /** 시트의 행 번호 */
  row: number;
  reason: "duplicate_id" | "bad_id" | "bad_cells";
  problem: string;
}

/** GET /api/words의 응답 */
export interface WordsResponse {
  words: Word[];
  skipped: {
    /** word_id가 빈 행의 수 */
    missing_id: number;
    rows: SkippedRow[];
  };
}

/** 앱에서 정하거나 고칠 수 있는 열 */
export type NewWord = Pick<Word, "word" | "pos" | "meaning" | "topic" | "memo">;
export type WordChanges = Partial<NewWord & Pick<Word, "archived">>;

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
