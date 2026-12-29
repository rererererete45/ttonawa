// 듣기의 모양과 번호 규칙 (명세서 5.8). 화면에서도 쓸 수 있게 서버 코드를 넣지 않는다.
import { readTerms, type Term } from "@/lib/practice/rules";

/** 한 줄. 교재의 한 문장이고, 너무 긴 문장은 쉼표에서 나눴다. */
export interface Line {
  /** 예: 1권 2편의 3번째 줄은 `L1-02-003` */
  line_id: string;
  /** 빈칸인 자리를 [[ ]]로 감싼 영어 */
  en: string;
  ko: string;
  /** 음원에서의 시작과 끝(초) */
  start: number;
  end: number;
  /** 띄어쓰기로 나눈 낱말마다의 시작과 끝. 소리가 없는 줄표 같은 것은 null */
  times: readonly (readonly [number, number] | null)[];
}

export interface Article {
  /** 예: 1권 2편은 `1-02` */
  id: string;
  book: number;
  no: number;
  section: string;
  title: string;
  title_ko: string;
  lines: readonly Line[];
  /** 교재에 실린 어휘와 핵심 표현 */
  terms: readonly Term[];
}

/** GET /api/listening의 응답 */
export interface ListeningResponse {
  articles: Article[];
  /** 시트에 있지만 읽지 못해 뺀 행 */
  skipped: { row: number; problem: string }[];
  /** 시트에 listening 탭이 있는가 */
  ready: boolean;
}

export interface LineKey {
  book: number;
  no: number;
  line: number;
}

export function parseLineId(id: string): LineKey | null {
  const [, book, no, line] = /^L([1-9])-(\d{2})-(\d{3})$/.exec(id)?.map(Number) ?? [];
  return no >= 1 && line >= 1 ? { book, no, line } : null;
}

export const articleIdOf = ({ book, no }: Pick<LineKey, "book" | "no">): string => `${book}-${String(no).padStart(2, "0")}`;
export const isArticleId = (id: string): boolean => /^[1-9]-\d{2}$/.test(id);

/** 글의 한 조각. blank는 몇 번째 빈칸인지이고, 빈칸이 아니면 null */
export interface Piece {
  text: string;
  blank: number | null;
}

export function piecesOf(en: string): Piece[] {
  let blank = -1;
  return en.split(/(\[\[.*?\]\])/).filter(Boolean).map((text) => {
    if (!text.startsWith("[[")) return { text, blank: null };
    blank += 1;
    return { text: text.slice(2, -2), blank };
  });
}
export const blanksOf = (en: string): string[] =>
  piecesOf(en).flatMap(({ text, blank }) => (blank === null ? [] : [text]));
export const plainOf = (en: string): string => en.replace(/\[\[|\]\]/g, "");

/** 대소문자, 띄어쓰기, 문장 부호는 보지 않는다. `don't`와 `dont`도 같다. */
const letters = (text: string): string => text.normalize("NFKC").toLowerCase().replace(/[^a-z0-9]/g, "");
export const isSame = (typed: string, answer: string): boolean => letters(typed) !== "" && letters(typed) === letters(answer);

/** 시트의 한 칸에 적는 낱말의 시각. 예: `11.36:11.6 - 11.6:11.8` */
export const writeTimes = (times: Line["times"]): string =>
  times.map((each) => (each ? each.join(":") : "-")).join(" ");
export function readTimes(cell: string): Line["times"] | null {
  const times = cell.trim().split(/\s+/).map((each) => {
    if (each === "-") return null;
    const [start, end] = each.split(":").map(Number);
    return [start, end] as const;
  });
  return times.every((each) => each === null || (each[0] >= 0 && each[1] >= each[0])) ? times : null;
}
export const readLineTerms = readTerms;
