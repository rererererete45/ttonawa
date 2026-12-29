import "server-only";
import {
  DEVICES, parseAnsweredAt, Q_TYPES, SCOPES, type LogEntry, type LogPage,
} from "@/lib/logs/rules";
import { parseWordId } from "@/lib/words/rules";
import { StoreError } from "./errors";
import { TAB_COLUMNS } from "./schema";
import { OutOfGridError, type Cell, type SheetsClient } from "./sheets/client";

const TAB = "logs";
const COLUMNS = TAB_COLUMNS.logs;
/** 한 번에 읽는 행의 수. Vercel의 응답 한도 4.5MB를 넘지 않게 나눈다. */
export const PAGE_ROWS = 4000;
const HEADER = { tab: TAB, from: 1, to: 1 };

/** 기록은 열의 자리로 쓰고 읽는다. 오른쪽에 열을 더하는 것은 괜찮다. */
function checkHeader(header: readonly Cell[] = []): void {
  if (COLUMNS.some((name, index) => String(header[index] ?? "").trim() !== name)) {
    throw new StoreError(
      "not_initialized",
      "logs 탭의 첫 행이 명세서와 달라요. 머리글을 원래대로 고쳐 주세요.",
    );
  }
}

const idOf = (cells: readonly Cell[] | undefined): string => String(cells?.[0] ?? "").trim();
const oneOf = <T extends string>(list: readonly T[], text: string): T | null =>
  list.find((each) => each === text) ?? null;

/** 시트에서 직접 고친 칸은 형식이 다를 수 있다. 계산에 꼭 필요한 칸이 잘못되면 null */
function toEntry(cells: readonly Cell[]): LogEntry | null {
  const text = (name: (typeof COLUMNS)[number]) =>
    String(cells[COLUMNS.indexOf(name)] ?? "").trim();
  const correct = { true: true, false: false }[text("correct").toLowerCase()];
  const q_type = oneOf(Q_TYPES, text("q_type"));
  const attempt = Number(text("attempt"));
  const answered_at = text("answered_at");
  const word_id = text("word_id");
  if (
    idOf(cells) === "" || q_type === null || correct === undefined ||
    !Number.isInteger(attempt) || attempt < 1 ||
    parseAnsweredAt(answered_at) === null || parseWordId(word_id) === null
  ) {
    return null;
  }
  return {
    log_id: idOf(cells),
    session_id: text("session_id"),
    answered_at,
    word_id,
    word: text("word"),
    q_type,
    scope: oneOf(SCOPES, text("scope")) ?? "range",
    attempt,
    correct,
    user_answer: String(cells[COLUMNS.indexOf("user_answer")] ?? ""),
    response_ms: Number(text("response_ms")) || 0,
    grade: Number(text("grade")) || null,
    device: oneOf(DEVICES, text("device")) ?? "other",
    example_id: text("example_id"),
  };
}

/**
 * after행까지 읽은 기기에 그 뒤의 기록을 준다. after행도 함께 읽어 log_id가 last와 같은지 본다.
 * 다르면 그사이 시트가 정렬되거나 행이 지워진 것이므로 처음부터 다시 읽는다.
 */
export async function readLogs(client: SheetsClient, after: number, last: string): Promise<LogPage> {
  const read = async (from: number) => {
    const [header, rows] = await client.batchGet([
      HEADER,
      { tab: TAB, from, to: from + PAGE_ROWS },
    ]);
    checkHeader(header[0]);
    return rows;
  };

  let from = after;
  let rows: Cell[][] | null = null;
  try {
    rows = await read(from);
  } catch (error) {
    if (!(error instanceof OutOfGridError)) throw error;
  }
  const reset = from > 1 && (!rows || rows.length === 0 || idOf(rows[0]) !== last);
  if (reset) {
    from = 1;
    rows = await read(from);
  }

  const page: LogPage = {
    entries: [],
    skipped: 0,
    reset,
    row: from + Math.max(rows!.length - 1, 0),
    last: idOf(rows!.at(-1)),
    more: rows!.length > PAGE_ROWS,
  };
  for (const cells of rows!.slice(1)) {
    if (cells.every((cell) => String(cell).trim() === "")) continue;
    const entry = toEntry(cells);
    if (entry) page.entries.push(entry);
    else page.skipped += 1;
  }
  return page;
}

/** 이 서버 안의 추가 요청을 한 줄로 세운다. 같은 기록이 겹쳐 와도 뒤의 요청이 앞의 결과를 본다. */
let turn: Promise<unknown> = Promise.resolve();

/** 시트에 없는 log_id만 맨 아래에 넣는다. 있던 행은 고치거나 지우지 않는다. */
export function appendLogs(client: SheetsClient, entries: readonly LogEntry[]): Promise<void> {
  // 줄을 선 시간까지 제한 시간에 넣는다. 기기는 이 시간이 지난 뒤에만 다시 보낸다 (lib/logs/recorder.ts).
  const budget = client.newBudget();
  const result = turn.then(async () => {
    if (entries.length === 0) return;
    const [header, ids] = await client.batchGet([HEADER, { tab: TAB, column: 0 }], budget);
    checkHeader(header[0]);
    const known = new Set(ids.map(idOf));
    const rows = entries
      .filter(({ log_id }) => !known.has(log_id))
      .map((entry) => COLUMNS.map((name) => entry[name] ?? ""));
    await client.append(TAB, rows, budget);
  });
  turn = result.catch(() => undefined);
  return result;
}
