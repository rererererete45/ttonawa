import "server-only";
import {
  articleIdOf, parseLineId, plainOf, readLineTerms, readTimes, type Article, type Line, type ListeningResponse,
} from "@/lib/listening/rules";
import { StoreError } from "./errors";
import { TAB_COLUMNS } from "./schema";
import type { Cell, SheetsClient } from "./sheets/client";

const TAB = "listening";
const COLUMNS = TAB_COLUMNS[TAB];
type Column = (typeof COLUMNS)[number];

export interface ListeningTable extends Omit<ListeningResponse, "ready"> {
  /** 편마다의 드라이브 파일 번호. 화면에는 보내지 않는다. */
  audio: ReadonlyMap<string, string>;
}

/** 한 줄이 잘못돼도 나머지는 들을 수 있게, 읽지 못한 행은 건너뛰고 알린다. 제목과 어휘는 편의 첫 줄에 적는다. */
export function readListeningTable([header = [], ...rows]: readonly Cell[][]): ListeningTable {
  const wrong = COLUMNS.filter((name, index) => String(header[index] ?? "").trim() !== name);
  if (wrong.length > 0) {
    throw new StoreError("corrupt_data", `listening 탭의 첫 행이 명세서와 달라요: ${wrong.join(", ")}`);
  }
  const articles = new Map<string, Omit<Article, "lines"> & { lines: Map<number, Line> }>();
  const audio = new Map<string, string>();
  const skipped: ListeningResponse["skipped"] = [];
  rows.forEach((cells, index) => {
    if (cells.every((cell) => String(cell).trim() === "")) return;
    const row = index + 2;
    const text = (name: Column) => String(cells[COLUMNS.indexOf(name)] ?? "").trim();
    if (text("archived").toLowerCase() === "true") return;
    const line_id = text("line_id");
    const key = parseLineId(line_id);
    const en = text("en").replace(/\s+/g, " ");
    const [start, end] = [Number(text("start") || NaN), Number(text("end") || NaN)];
    const times = readTimes(text("times"));
    const problems = [
      ...(key ? [] : ["line_id"]),
      ...(en && !/\[\[\s*\]\]/.test(en) ? [] : ["en"]),
      ...(start >= 0 && end > start ? [] : ["start, end"]),
      ...(times && times.length === plainOf(en).split(" ").length ? [] : ["times"]),
    ];
    if (problems.length > 0) {
      skipped.push({ row, problem: `비었거나 읽을 수 없는 칸이 있어요: ${problems.join(", ")}` });
      return;
    }
    const id = articleIdOf(key!);
    const article = articles.get(id) ?? {
      id, book: key!.book, no: key!.no, section: "", title: "", title_ko: "", terms: [], lines: new Map(),
    };
    if (article.lines.has(key!.line)) {
      skipped.push({ row, problem: "번호가 앞의 행과 겹쳐요" });
      return;
    }
    article.lines.set(key!.line, { line_id, en, ko: text("ko"), start, end, times: times! });
    article.section ||= text("section");
    article.title ||= text("title");
    article.title_ko ||= text("title_ko");
    if (article.terms.length === 0) article.terms = readLineTerms(text("terms"));
    if (text("audio")) audio.set(id, text("audio"));
    articles.set(id, article);
  });
  return {
    articles: [...articles.values()]
      .sort((a, b) => a.book - b.book || a.no - b.no)
      .map((article) => ({
        ...article,
        lines: [...article.lines].sort(([a], [b]) => a - b).map(([, line]) => line),
      })),
    skipped,
    audio,
  };
}

/** 탭이 아직 없으면 null. 듣기를 넣기 전에도 앱은 그대로 쓸 수 있어야 한다. */
export async function loadListeningTable(client: SheetsClient): Promise<ListeningTable | null> {
  let values: Cell[][];
  try {
    [values] = await client.batchGet([TAB]);
  } catch (error) {
    if (error instanceof StoreError && error.code === "not_initialized") return null;
    throw error;
  }
  return readListeningTable(values);
}

/** 그 편의 음원만 준다. 시트에 적히지 않은 파일은 주소를 알아도 받을 수 없다. */
export async function audioFileOf(client: SheetsClient, id: string): Promise<string> {
  const column = (name: Column) => ({ tab: TAB, column: COLUMNS.indexOf(name) });
  const [ids, files] = await client.batchGet([column("line_id"), column("audio")]);
  const row = ids.findIndex(([cell], index) => {
    const key = parseLineId(String(cell ?? "").trim());
    return key && articleIdOf(key) === id && String(files[index]?.[0] ?? "").trim() !== "";
  });
  const file = row < 0 ? "" : String(files[row][0]).trim();
  if (!/^[\w-]{10,}$/.test(file)) throw new StoreError("not_found", "이 편의 음원이 시트에 적혀 있지 않아요.");
  return file;
}
