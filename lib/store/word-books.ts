import "server-only";
// 시트에 탭으로 더한 교재 (명세서 8장). `words_해커스` 탭을 만들면 `해커스`라는 책이 앱에 생긴다.
import { formatWordId, isAddedBook, type Book, type SkippedRow, type Word } from "@/lib/words/rules";
import { StoreError } from "./errors";
import type { Cell, SheetsClient } from "./sheets/client";
import { readWordTable, toFlag, type WordColumn, type WordTable } from "./words";

/** 머리글은 한글로 적어도 된다. 순서는 상관없고, 없는 열은 빈칸으로 본다. */
const TITLES: Partial<Record<WordColumn, readonly string[]>> = {
  day: ["day"], no: ["no", "번호"], word: ["word", "단어"], pos: ["pos", "품사"], meaning: ["meaning", "뜻"],
  topic: ["topic", "주제"], memo: ["memo", "메모"], archived: ["archived", "보관"], updated_at: ["updated_at"],
};
const NEEDED = ["day", "no", "word", "meaning"] as const satisfies readonly WordColumn[];
const PREFIX = "words_";

/** 탭의 이름에서 책을 알아낸다. 띄어쓰기와 기호는 _로 바꾼다. 교재의 탭이 아니면 null */
export function bookOfTab(title: string): Book | null {
  if (!title.startsWith(PREFIX)) return null;
  const name = title.slice(PREFIX.length).normalize("NFC").trim().replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_|_$/g, "");
  return isAddedBook(name) ? name : null;
}

const readCount = (cell: Cell, most: number): number | null => {
  const text = String(cell).trim();
  return /^\d+$/.test(text) && Number(text) >= 1 && Number(text) <= most ? Number(text) : null;
};

/** 한 행이 잘못돼도 나머지는 쓸 수 있게, 읽지 못한 행은 빼고 알린다. */
export function readAddedBook(book: Book, tab: string, [header = [], ...rows]: readonly Cell[][]): WordTable {
  const titles = header.map((cell) => String(cell).normalize("NFC").trim().toLowerCase());
  const columns = new Map<WordColumn, number>();
  for (const [name, wanted] of Object.entries(TITLES) as [WordColumn, readonly string[]][]) {
    const at = titles.findIndex((title) => wanted.includes(title));
    if (at >= 0) columns.set(name, at);
  }
  const words: Word[] = [];
  const rowsById = new Map<string, number[]>();
  const problems: SkippedRow[] = [];
  const skip = (row: number, problem: string) => problems.push({ tab, row, reason: "added", problem });
  const missing = NEEDED.filter((name) => !columns.has(name));
  if (missing.length > 0) skip(1, `첫 행에 ${missing.join(", ")} 머리글이 없어요`);
  else {
    rows.forEach((cells, index) => {
      const row = index + 2;
      if (cells.every((each) => String(each).trim() === "")) return;
      const cell = (name: WordColumn): Cell => cells[columns.get(name) ?? -1] ?? "";
      const text = (name: WordColumn) => String(cell(name)).normalize("NFC").trim();
      const [day, no] = [readCount(cell("day"), 99), readCount(cell("no"), 999_999)];
      const archived = toFlag(cell("archived"));
      const wrong = [
        ...(day ? [] : ["day"]), ...(no ? [] : ["no"]),
        ...(["word", "meaning"] as const).filter((name) => text(name) === ""), ...(archived === null ? ["archived"] : []),
      ];
      if (wrong.length > 0) return skip(row, `비었거나 읽을 수 없는 칸이 있어요: ${wrong.join(", ")}`);
      const key = { book, day: day!, no: no! };
      const word_id = formatWordId(key);
      const known = rowsById.get(word_id);
      if (known) {
        known.push(row);
        return skip(row, `day와 no가 ${known[0]}행과 같아요`);
      }
      rowsById.set(word_id, [row]);
      words.push({
        word_id, ...key, topic: text("topic"), word: text("word"), pos: text("pos"), meaning: text("meaning"),
        memo: text("memo"), archived: archived!, updated_at: text("updated_at"),
      });
    });
  }
  words.sort((a, b) => a.day - b.day || a.no - b.no);
  return { columns, words, rowsById, missingId: 0, problems };
}

const tabsOf = async (client: SheetsClient): Promise<string[]> => (await client.describe()).tabs.map(({ title }) => title);
/** 교재마다의 탭. 이름만 다르게 적은 탭이 둘이면 앞의 것만 읽는다. */
const booksOf = (tabs: readonly string[]): Map<Book, string> =>
  new Map([...tabs].sort().reverse().flatMap((tab) => {
    const book = bookOfTab(tab);
    return book ? [[book, tab] as const] : [];
  }));

/** 앱의 모든 영어 단어: words 탭과 더한 교재들 */
export async function loadAllWords(client: SheetsClient): Promise<{ words: Word[]; missingId: number; problems: SkippedRow[] }> {
  // 탭의 목록을 기다리는 동안 늘 있는 탭을 먼저 받는다.
  const [[values], tabs] = await Promise.all([client.batchGet(["words"]), tabsOf(client)]);
  const base = readWordTable(values);
  const books = [...booksOf(tabs)].reverse();
  const more = books.length > 0 ? await client.batchGet(books.map(([, tab]) => tab)) : [];
  const added = books.map(([book, tab], index) => readAddedBook(book, tab, more[index]));
  return {
    words: [base, ...added].flatMap(({ words }) => words),
    missingId: base.missingId, problems: [base, ...added].flatMap(({ problems }) => problems),
  };
}

/** 더한 교재가 있는 탭과 그 내용을 읽는 방법 */
export async function findAddedBook(client: SheetsClient, book: Book): Promise<{ tab: string; load: () => Promise<WordTable> }> {
  const tab = booksOf(await tabsOf(client)).get(book);
  if (!tab) throw new StoreError("not_found", "단어를 찾을 수 없어요.");
  return { tab, load: async () => readAddedBook(book, tab, (await client.batchGet([tab]))[0]) };
}
