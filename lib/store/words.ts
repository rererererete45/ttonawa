import "server-only";
import { formatWordId, parseWordId, type Word } from "@/lib/words/rules";
import { StoreError } from "./errors";
import { TAB_COLUMNS } from "./schema";
import type { Cell, RowValues, SheetsClient } from "./sheets/client";

type Column = (typeof TAB_COLUMNS.words)[number];

export interface RowProblem {
  /** 시트의 행 번호 */
  row: number;
  problem: string;
}

export interface WordTable {
  /** 열 이름별 위치 (0부터) */
  columns: ReadonlyMap<Column, number>;
  /** 읽을 수 있는 단어. 책, Day, 번호 순이라 시트를 정렬해도 같다. */
  words: Word[];
  /** word_id 칸의 글자별 행 번호. 형식이 틀리거나 겹친 것도 들어 있다. */
  rowsById: ReadonlyMap<string, readonly number[]>;
  /** 내용은 있는데 word_id가 빈 행의 수 */
  missingId: number;
  /** 읽지 못하고 건너뛴 행 */
  problems: RowProblem[];
}

function readColumns(header: readonly Cell[]): Map<Column, number> {
  const titles = header.map((cell) => String(cell).trim());
  const wrong = TAB_COLUMNS.words.filter(
    (name) => titles.filter((title) => title === name).length !== 1,
  );
  if (wrong.length > 0) {
    throw new StoreError(
      "not_initialized",
      `words 탭의 첫 행에 머리글이 없거나 여러 번 있어요: ${wrong.join(", ")}`,
    );
  }
  return new Map(TAB_COLUMNS.words.map((name) => [name, titles.indexOf(name)]));
}

/** 시트에서 직접 고친 칸은 형식이 다를 수 있어, 뜻이 분명한 것만 맞춘다. */
function toInteger(cell: Cell, fallback: number): number | null {
  const text = String(cell).trim();
  if (text === "") return fallback;
  return /^\d+$/.test(text) ? Number(text) : null;
}

function toFlag(cell: Cell): boolean | null {
  const text = String(cell).trim().toLowerCase();
  if (text === "true") return true;
  return text === "" || text === "false" ? false : null;
}

/** 한 행이 잘못돼도 나머지 단어는 쓸 수 있게, 읽지 못한 행은 건너뛰고 알린다. */
export function readWordTable(values: readonly Cell[][]): WordTable {
  const columns = readColumns(values[0] ?? []);
  const words: Word[] = [];
  const rowsById = new Map<string, number[]>();
  const problems: RowProblem[] = [];
  let missingId = 0;

  values.slice(1).forEach((cells, index) => {
    const row = index + 2;
    const cell = (name: Column): Cell => cells[columns.get(name)!] ?? "";
    const text = (name: Column) => String(cell(name));
    if (cells.every((each) => String(each).trim() === "")) return;

    const word_id = text("word_id").trim();
    if (word_id === "") {
      missingId += 1;
      return;
    }
    const rows = rowsById.get(word_id);
    if (rows) {
      rows.push(row);
      problems.push({ row, problem: `word_id가 ${rows[0]}행과 겹쳐요` });
      return;
    }
    rowsById.set(word_id, [row]);

    const key = parseWordId(word_id);
    if (!key) {
      problems.push({ row, problem: "word_id는 A-01-001 형식이어야 해요" });
      return;
    }
    const day = toInteger(cell("day"), key.day);
    const no = toInteger(cell("no"), key.no);
    const archived = toFlag(cell("archived"));
    const wrong = [
      ...(["word", "meaning"] as const).filter((name) => text(name).trim() === ""),
      ...(["", key.book].includes(text("book").trim()) ? [] : ["book"]),
      ...(day === key.day ? [] : ["day"]),
      ...(no === key.no ? [] : ["no"]),
      ...(archived === null ? ["archived"] : []),
    ];
    if (wrong.length > 0) {
      problems.push({ row, problem: `비었거나 word_id와 맞지 않는 칸이 있어요: ${wrong.join(", ")}` });
      return;
    }
    words.push({
      word_id,
      ...key,
      topic: text("topic"),
      word: text("word"),
      pos: text("pos"),
      meaning: text("meaning"),
      memo: text("memo"),
      archived: archived!,
      updated_at: text("updated_at"),
    });
  });

  const order = (word: Word) => formatWordId({ ...word, no: word.no + 1_000_000 });
  words.sort((a, b) => (order(a) < order(b) ? -1 : 1));
  return { columns, words, rowsById, missingId, problems };
}

export async function loadWordTable(client: SheetsClient): Promise<WordTable> {
  const [values] = await client.batchGet(["words"]);
  return readWordTable(values);
}

/** 넘긴 열만 채운다. 나머지와 사용자가 만든 열은 null이라 그대로 남는다. */
export function toWordRow(
  columns: WordTable["columns"],
  values: Partial<Word>,
): RowValues {
  const row: RowValues = new Array(Math.max(...columns.values()) + 1).fill(null);
  for (const [name, value] of Object.entries(values)) {
    row[columns.get(name as Column)!] = value;
  }
  return row;
}
