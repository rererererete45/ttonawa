// 단어의 모양과 키 규칙 (명세서 3장, 8장). 화면에서도 쓸 수 있게 서버 코드를 넣지 않는다.
import type { JlptLevel } from "@/lib/japanese/rules";

/** A 기본, B 800점, C 900점, D 내 단어장, E 비밀과외, J 일본어 */
type KnownBook = "A" | "B" | "C" | "D" | "E" | "J";
/**
 * 시트에 `words_이름` 탭으로 더한 교재는 그 이름이 책의 코드다. 두 글자부터라 한 글자인 위의 책과 겹치지 않는다.
 * 숫자만 있거나 `L1` 같은 이름은 듣기의 번호와 헷갈려 쓰지 않는다.
 */
export type Book = KnownBook | (string & {});
const ADDED_NAME = "(?!L?\\d+(?:-|$))[\\p{L}\\p{N}_]{2,20}";
export const isAddedBook = (book: string): boolean => new RegExp(`^${ADDED_NAME}$`, "u").test(book);

/** 책에서 단어가 나오는 자리와 그 책에 적힌 뜻 */
export interface Place {
  book: Book;
  day: number;
  no: number;
  pos: string;
  meaning: string;
}

/** 일본어 낱말에만 있는 것 */
export interface JapanesePart {
  /** 가나로 적은 읽기 */
  reading: string;
  /** 글자마다의 읽기. `発[はつ]言[げん]` */
  ruby: string;
  /** 같은 글자를 읽는 다른 올바른 방법. 틀린 보기로 내지 않는다. */
  also: readonly string[];
  /** 이 낱말로 배우는 한자. JLPT 단어장에만 있는 낱말이면 비어 있다. */
  kanji: string;
  /** JLPT 단어장의 자리. 거기 없는 낱말이면 없다. */
  jlpt?: { level: JlptLevel; no: number };
  example?: { ja: string; ko: string };
}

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
  /** 같은 단어가 나오는 다른 책의 자리. 시트에는 없고 화면에서 합칠 때 생긴다 (lib/words/places.ts). */
  also?: readonly Place[];
  ja?: JapanesePart;
}

/** 시트에 있지만 읽지 못해 뺀 행 */
export interface SkippedRow {
  /** 시트의 행 번호 */
  row: number;
  /** words 탭이 아니면 그 이름 */
  tab?: string;
  reason: "duplicate_id" | "bad_id" | "bad_cells" | "added";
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

/** 예: A책 Day 1의 1번은 `A-01-001`, `words_해커스` 탭의 단어는 `해커스-01-001` */
export function formatWordId({ book, day, no }: WordKey): string {
  return `${book}-${String(day).padStart(2, "0")}-${String(no).padStart(3, "0")}`;
}

const WORD_ID = new RegExp(`^([A-EJ]|${ADDED_NAME})-(\\d{2})-(\\d{3,6})$`, "u");
/** 형식이 다르면 null */
export function parseWordId(id: string): WordKey | null {
  const match = WORD_ID.exec(id);
  if (!match) return null;
  const key = { book: match[1], day: Number(match[2]), no: Number(match[3]) };
  return key.no >= 1 && formatWordId(key) === id ? key : null;
}
