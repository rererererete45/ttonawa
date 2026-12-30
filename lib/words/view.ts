// 단어장 화면이 쓰는 계산. 화면 코드와 떼어 두어 따로 시험한다.
import { posParts } from "./compare";
import { placesOf, seenAt } from "./places";
import { parseWordId, type Book, type Word, type WordsResponse } from "./rules";

export const BOOK_NAMES: Record<Book, string> = {
  A: "기본",
  B: "800점",
  C: "900점",
  E: "비밀과외",
  D: "내 단어장",
  J: "일본어",
};
/** 영어 화면에 늘어놓는 순서. 일본어는 화면이 따로 있다. */
export const BOOKS: readonly Book[] = ["A", "B", "C", "E", "D"];
/** Day마다 주제가 있고 책끼리 같은 책. 내 단어장은 단어마다 적고, 비밀과외에는 주제가 없다. */
const WITH_TOPICS: readonly Book[] = ["A", "B", "C", "J"];
export const hasDayTopic = (book: Book): boolean => WITH_TOPICS.includes(book);

/** 시험에 낼 수 있는 단어가 있는 책 */
export const booksIn = (words: readonly Word[]): Book[] => {
  const found = new Set(words.filter(({ archived }) => !archived).flatMap((word) => placesOf(word).map(({ book }) => book)));
  return BOOKS.filter((book) => found.has(book));
};

/** Day별 주제. 책마다 표기가 조금 달라 A책의 이름으로 통일한다 (명세서 3.2). */
export type Topics = ReadonlyMap<number, string>;

export function topicsByDay(words: readonly Word[]): Topics {
  const topics = new Map<number, string>();
  for (const { book, day, topic } of words) {
    if (book === "A" && topic && !topics.has(day)) topics.set(day, topic);
  }
  return topics;
}

/** Day에 주제가 없는 책은 단어에 적어 둔 주제를 쓴다. */
export function topicOf({ word_id, topic }: Word, topics: Topics): string {
  // 비밀과외에서 본 단어도 주제는 원래 책의 것이다.
  const key = parseWordId(word_id)!;
  // 일본어의 일차는 고른 날수에 따라 바뀐다. 주제는 단어에 적혀 있다.
  if (key.book === "J") return topic;
  return hasDayTopic(key.book) ? (topics.get(key.day) ?? topic) : topic;
}

/** 예: `기본 · Day 1 채용`, `비밀과외 · Day 3`, `내 단어장`. 목록에서 이미 고른 책과 Day(known)는 되풀이하지 않는다. */
export function placeOf(word: Word, topics: Topics, known: Partial<Pick<Filter, "book" | "day">> = {}): string {
  const topic = word.book === "E" ? "" : topicOf(word, topics);
  const place = word.book === "D" ? topic : known.day ? "" : `Day ${word.day} ${topic}`.trim();
  return [known.book ? "" : BOOK_NAMES[word.book], place].filter(Boolean).join(" · ");
}

/** 단어장에 있는 품사. 많은 순. `명사, 동사`처럼 품사가 여럿인 단어는 각각의 품사에서 모두 센다. */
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

/** 검색은 단어와 뜻에서 찾는다. 책이나 Day를 고르면 그 자리에서 본 단어를 그 책의 순서로 돌려준다. */
export function filterWords(words: readonly Word[], filter: Filter): readonly Word[] {
  const query = plain(filter.query);
  if (!query && !filter.book && !filter.day && !filter.pos) return words;
  const found: Word[] = [];
  for (const word of words) {
    const places = placesOf(word);
    const place = places.find(
      ({ book, day }) => (!filter.book || book === filter.book) && (!filter.day || day === filter.day),
    );
    if (
      place &&
      (!filter.pos || places.some(({ pos }) => posParts(pos).includes(filter.pos))) &&
      (!query || plain(word.word).includes(query) || places.some(({ meaning }) => plain(meaning).includes(query)))
    ) {
      found.push(seenAt(word, place));
    }
  }
  return filter.book ? found.sort((a, b) => a.day - b.day || a.no - b.no) : found;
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
