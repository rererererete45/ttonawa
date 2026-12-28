// 단어장 화면이 쓰는 계산. 화면 코드와 떼어 두어 따로 시험한다.
import type { Book, Word, WordsResponse } from "./rules";

export const BOOK_NAMES: Record<Book, string> = {
  A: "기본",
  B: "800점",
  C: "900점",
  D: "내 단어장",
};
export const BOOKS = Object.keys(BOOK_NAMES) as Book[];

/** Day별 주제. 책마다 표기가 조금 달라 A책의 이름으로 통일한다 (명세서 3.2). */
export type Topics = ReadonlyMap<number, string>;

export function topicsByDay(words: readonly Word[]): Topics {
  const topics = new Map<number, string>();
  for (const { book, day, topic } of words) {
    if (book === "A" && topic && !topics.has(day)) topics.set(day, topic);
  }
  return topics;
}

/** 내 단어장은 Day가 없으므로 적어 둔 주제를 그대로 쓴다. */
export function topicOf(word: Word, topics: Topics): string {
  return word.book === "D" ? word.topic : (topics.get(word.day) ?? word.topic);
}

/** 예: `기본 · Day 1 채용`, `내 단어장` */
export function placeOf(word: Word, topics: Topics): string {
  const topic = topicOf(word, topics);
  const place = word.book === "D" ? topic : `Day ${word.day} ${topic}`.trim();
  return [BOOK_NAMES[word.book], place].filter(Boolean).join(" · ");
}

/** `명사, 동사`처럼 품사가 여럿인 단어는 각각의 품사에서 모두 나온다. */
const posParts = (pos: string): string[] =>
  pos.split(",").map((part) => part.trim()).filter(Boolean);

/** 단어장에 있는 품사. 많은 순 */
export function listPos(words: readonly Word[]): string[] {
  const counts = new Map<string, number>();
  for (const { pos } of words) {
    for (const part of posParts(pos)) counts.set(part, (counts.get(part) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]).map(([part]) => part);
}

export interface Filter {
  book: Book | "";
  /** 0이면 전체 */
  day: number;
  pos: string;
  query: string;
}
export const NO_FILTER: Filter = { book: "", day: 0, pos: "", query: "" };

const plain = (text: string) => text.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();

/** 검색은 단어와 뜻에서 찾는다. */
export function filterWords(words: readonly Word[], filter: Filter): readonly Word[] {
  const query = plain(filter.query);
  if (!query && !filter.book && !filter.day && !filter.pos) return words;
  return words.filter(
    (each) =>
      (!filter.book || each.book === filter.book) &&
      (!filter.day || each.day === filter.day) &&
      (!filter.pos || posParts(each.pos).includes(filter.pos)) &&
      (!query || plain(each.word).includes(query) || plain(each.meaning).includes(query)),
  );
}

export interface SkippedGroup {
  title: string;
  help: string;
  /** 한 행에 하나씩. 번호가 없는 행은 개수만 안다. */
  details: string[];
}

/** 시트에 있지만 앱에 나오지 않는 행을 이유별로 묶는다. */
export function groupSkipped({ missing_id, rows }: WordsResponse["skipped"]): SkippedGroup[] {
  const details = (reason: (typeof rows)[number]["reason"]) =>
    rows.filter((row) => row.reason === reason).map(({ row, problem }) => `${row}행: ${problem}`);
  const duplicate = details("duplicate_id");
  const badId = details("bad_id");
  const badCells = details("bad_cells");
  return [
    ...(missing_id > 0
      ? [
          {
            title: `번호가 없는 행 ${missing_id}개`,
            help: "word_id 칸에 D-00-001 형식의 번호를 적으면 나와요. 이미 쓴 번호는 피해 주세요.",
            details: [],
          },
        ]
      : []),
    ...(duplicate.length > 0
      ? [
          {
            title: `번호가 겹친 행 ${duplicate.length}개`,
            help: "번호가 같으면 위에 있는 행만 나와요. 아래 행의 word_id를 바꿔 주세요.",
            details: duplicate,
          },
        ]
      : []),
    ...(badId.length > 0
      ? [
          {
            title: `번호 형식이 다른 행 ${badId.length}개`,
            help: "내 단어는 D-00-001 형식으로 적어 주세요.",
            details: badId,
          },
        ]
      : []),
    ...(badCells.length > 0
      ? [
          {
            title: `값이 잘못된 행 ${badCells.length}개`,
            help: "시트에서 해당 칸을 고치면 나와요.",
            details: badCells,
          },
        ]
      : []),
  ];
}

export const countSkipped = ({ missing_id, rows }: WordsResponse["skipped"]): number =>
  missing_id + rows.length;

/** 화면에 그릴 줄의 범위. 5,000줄을 모두 그리면 휴대폰에서 끊긴다. */
export function visibleRange(
  scrollTop: number,
  viewHeight: number,
  rowHeight: number,
  count: number,
  extra = 8,
): { start: number; end: number } {
  const start = Math.max(0, Math.min(Math.floor(scrollTop / rowHeight), count) - extra);
  const end = Math.min(count, Math.ceil((scrollTop + viewHeight) / rowHeight) + extra);
  return { start, end: Math.max(start, end) };
}
