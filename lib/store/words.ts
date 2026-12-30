import "server-only";
import {
  formatWordId,
  parseWordId,
  type NewWord,
  type SkippedRow,
  type Word,
  type WordChanges,
} from "@/lib/words/rules";
import { StoreError } from "./errors";
import { TAB_COLUMNS } from "./schema";
import type { Cell, ReadTarget, RowValues, SheetsClient } from "./sheets/client";
import { toKstIso } from "@/lib/time";

export type WordColumn = (typeof TAB_COLUMNS.words)[number];
type Column = WordColumn;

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
  problems: SkippedRow[];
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

export function toFlag(cell: Cell): boolean | null {
  const text = String(cell).trim().toLowerCase();
  if (text === "true") return true;
  return text === "" || text === "false" ? false : null;
}

/** 한 행이 잘못돼도 나머지 단어는 쓸 수 있게, 읽지 못한 행은 건너뛰고 알린다. */
export function readWordTable(values: readonly Cell[][]): WordTable {
  const columns = readColumns(values[0] ?? []);
  const words: Word[] = [];
  const rowsById = new Map<string, number[]>();
  const problems: SkippedRow[] = [];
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
      problems.push({ row, reason: "duplicate_id", problem: `word_id가 ${rows[0]}행과 겹쳐요` });
      return;
    }
    rowsById.set(word_id, [row]);

    const key = parseWordId(word_id);
    // 일본어 낱말은 japanese 탭에 둔다.
    if (!key || key.book === "J") {
      problems.push({ row, reason: "bad_id", problem: "word_id는 A-01-001 형식이어야 해요" });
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
      problems.push({
        row,
        reason: "bad_cells",
        problem: `비었거나 word_id와 맞지 않는 칸이 있어요: ${wrong.join(", ")}`,
      });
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
  values: Partial<Omit<Word, "also" | "ja">>,
): RowValues {
  const row: RowValues = new Array(Math.max(...columns.values()) + 1).fill(null);
  for (const [name, value] of Object.entries(values)) {
    const at = columns.get(name as Column);
    // 더한 교재의 탭에는 없는 열이 있을 수 있다.
    if (at !== undefined) row[at] = value;
  }
  return row;
}

/** 앱에서 추가한 단어는 모두 D책 Day 0이다 (명세서 5.3). */
const OWN = { book: "D", day: 0 } as const;

/**
 * 단어를 가리키는 다른 탭의 word_id 열. 시트에서 단어 행을 지워도 기록은 남으므로
 * 여기 남은 번호도 다시 쓰지 않는다. 다시 쓰면 예전 기록이 새 단어에 붙는다.
 */
const REFERENCES: ReadTarget[] = (["logs", "states", "examples"] as const).map((tab) => ({
  tab,
  column: (TAB_COLUMNS[tab] as readonly string[]).indexOf("word_id"),
}));

function nextOwnNumber(ids: Iterable<string>): number {
  let highest = 0;
  for (const id of ids) {
    const key = parseWordId(id.trim());
    if (key?.book === OWN.book && key.day === OWN.day) highest = Math.max(highest, key.no);
  }
  return highest + 1;
}

const ownKey = (no: number) => {
  const key = { ...OWN, no };
  return { word_id: formatWordId(key), ...key };
};

/** 이 서버 안의 추가 요청을 한 줄로 세운다. 다른 서버 인스턴스와는 추가한 뒤에 확인해서 가린다. */
let turn: Promise<unknown> = Promise.resolve();

export function createWord(
  client: SheetsClient,
  input: NewWord,
  now: () => number = Date.now,
): Promise<Word> {
  const result = turn.then(() => addWord(client, input, now));
  turn = result.catch(() => undefined);
  return result;
}

async function addWord(client: SheetsClient, input: NewWord, now: () => number): Promise<Word> {
  const [values, ...references] = await client.batchGet(["words", ...REFERENCES]);
  const { columns, rowsById } = readWordTable(values);
  const used = references.flatMap((rows) => rows.map(([cell]) => String(cell ?? "")));
  const word: Word = {
    ...ownKey(nextOwnNumber([...rowsById.keys(), ...used])),
    ...input,
    archived: false,
    updated_at: toKstIso(now()),
  };
  await client.append("words", [toWordRow(columns, word)]);
  try {
    return await settleNumber(client, word);
  } catch {
    // 단어는 이미 들어갔다. "저장되지 않았다"로 알리면 다시 눌러 겹친다.
    throw new StoreError(
      "write_unknown",
      "단어는 넣었지만 번호가 겹치지 않는지 확인하지 못했어요. 단어장을 새로 열어 확인해 주세요.",
    );
  }
}

/**
 * 다른 서버 인스턴스가 거의 동시에 같은 번호를 썼는지 다시 읽어 본다.
 * 시트는 추가한 순서대로 아래에 쌓이므로 맨 위의 행이 번호를 갖고, 나머지는 새 번호로 옮긴다.
 * 모두 같은 규칙을 따르므로 서로 물어보지 않아도 결과가 같다.
 */
async function settleNumber(client: SheetsClient, word: Word): Promise<Word> {
  let current = word;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const { rowsById, mine } = await findOwnRow(client, current);
    if (mine === rowsById.get(current.word_id)![0]) return current;

    const moved = { ...current, ...ownKey(nextOwnNumber(rowsById.keys())) };
    await client.updateRows("words", async () => {
      const found = await findOwnRow(client, current).catch(() => null);
      // 결과를 모르고 다시 보내는 경우다. 이미 옮겨졌으면 할 일이 없다.
      if (!found) return [];
      const { word_id, no } = moved;
      return [{ row: found.mine, values: toWordRow(found.columns, { word_id, no }) }];
    });
    current = moved;
  }
  throw new StoreError("unavailable", "번호를 정하지 못했습니다.");
}

/** 같은 번호의 행 가운데 내가 넣은 내용과 똑같은 행을 찾는다. */
async function findOwnRow(client: SheetsClient, word: Word) {
  const [values] = await client.batchGet(["words"]);
  const table = readWordTable(values);
  const mine = table.rowsById.get(word.word_id)?.find((row) =>
    [...table.columns].every(([name, column]) => (values[row - 1][column] ?? "") === word[name]),
  );
  if (mine === undefined) throw new StoreError("unavailable", "넣은 행을 찾지 못했습니다.");
  return { ...table, mine };
}

/** 바뀐 칸만 쓴다. 바뀐 것이 없으면 쓰지 않는다. */
export async function updateWord(
  client: SheetsClient,
  id: string,
  changes: WordChanges,
  now: () => number = Date.now,
  /** 시트에 더한 교재의 단어면 그 탭과 읽는 방법 */
  { tab, load }: { tab: string; load: () => Promise<WordTable> } = { tab: "words", load: () => loadWordTable(client) },
): Promise<Word> {
  let saved: Word | undefined;
  // 보낼 때마다 다시 읽어 행을 찾는다. 그사이 시트가 정렬되면 다른 단어를 덮어쓰기 때문이다.
  await client.updateRows(tab, async () => {
    const { columns, words, rowsById } = await load();
    const rows = rowsById.get(id);
    if (!rows) throw new StoreError("not_found", "단어를 찾을 수 없어요.");
    const current = words.find((word) => word.word_id === id);
    if (!current || rows.length > 1) {
      throw new StoreError(
        "corrupt_data",
        `시트의 ${rows.join(", ")}행에 겹치거나 잘못된 값이 있어 고치지 않았어요. 시트에서 먼저 고쳐 주세요.`,
      );
    }
    const changed = Object.fromEntries(
      Object.entries(changes).filter(([name, value]) => current[name as Column] !== value),
    );
    if (Object.keys(changed).length === 0) {
      saved = current;
      return [];
    }
    const missing = Object.keys(changed).filter((name) => !columns.has(name as Column));
    if (missing.length > 0) {
      throw new StoreError("not_initialized", `${tab} 탭의 첫 행에 ${missing.join(", ")} 머리글을 넣으면 저장할 수 있어요.`);
    }
    const updates = { ...changed, updated_at: toKstIso(now()) };
    saved = { ...current, ...updates };
    // 읽은 직후 정렬되면 다른 행에 쓸 수 있다. 번호도 함께 써 두면 겹친 번호로 드러난다.
    const { day, no } = current;
    const row = columns.has("word_id") ? { word_id: id, ...updates } : { day, no, ...updates };
    return [{ row: rows[0], values: toWordRow(columns, row) }];
  });
  return saved!;
}
