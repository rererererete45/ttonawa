import "server-only";
import {
  articleIdOf, parseLineId, plainOf, readLineTerms, readTimes, ROLES, toeicPartOf,
  type Article, type Line, type ListeningResponse, type ListenQuestion, type Role,
} from "@/lib/listening/rules";
import { LETTERS } from "@/lib/practice/rules";
import { StoreError } from "./errors";
import { TAB_COLUMNS } from "./schema";
import type { Cell, SheetsClient } from "./sheets/client";

const TAB = "listening";
const COLUMNS = TAB_COLUMNS[TAB];
type Column = (typeof COLUMNS)[number];
/** 토익을 넣으며 더한 열. 예전에 만든 탭에는 없을 수 있다. */
const LATER: readonly string[] = ["role", "unit"] satisfies Column[];
const QUESTIONS = "listening_questions";
const QUESTION_COLUMNS = TAB_COLUMNS[QUESTIONS];
type QuestionColumn = (typeof QUESTION_COLUMNS)[number];

export interface ListeningTable extends Omit<ListeningResponse, "ready"> {
  /** 편마다의 드라이브 파일 번호. 화면에는 보내지 않는다. */
  audio: ReadonlyMap<string, string>;
}

/** 한 줄이 잘못돼도 나머지는 들을 수 있게, 읽지 못한 행은 건너뛰고 알린다. 제목과 어휘는 편의 첫 줄에 적는다. */
export function readListeningTable([header = [], ...rows]: readonly Cell[][]): ListeningTable {
  const wrong = COLUMNS.filter((name, index) => {
    const title = String(header[index] ?? "").trim();
    return title !== name && !(title === "" && LATER.includes(name));
  });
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
    const role = text("role").toUpperCase();
    const problems = [
      ...(key ? [] : ["line_id"]),
      ...(en && !/\[\[\s*\]\]/.test(en) ? [] : ["en"]),
      ...(start >= 0 && end > start ? [] : ["start, end"]),
      ...(times && times.length === plainOf(en).split(" ").length ? [] : ["times"]),
      ...((ROLES as readonly string[]).includes(role) ? [] : ["role"]),
    ];
    if (problems.length > 0) {
      skipped.push({ row, problem: `비었거나 읽을 수 없는 칸이 있어요: ${problems.join(", ")}` });
      return;
    }
    const id = articleIdOf(key!);
    const article = articles.get(id) ?? {
      id, book: key!.book, no: key!.no, section: "", unit: "", track: id, title: "", title_ko: "", terms: [],
      questions: [], lines: new Map(),
    };
    if (article.lines.has(key!.line)) {
      skipped.push({ row, problem: "번호가 앞의 행과 겹쳐요" });
      return;
    }
    article.lines.set(key!.line, { line_id, en, ko: text("ko"), start, end, times: times!, role: role as Role });
    article.section ||= text("section");
    article.unit ||= text("unit");
    article.title ||= text("title");
    article.title_ko ||= text("title_ko");
    if (article.terms.length === 0) article.terms = readLineTerms(text("terms"));
    if (text("audio")) audio.set(id, text("audio"));
    articles.set(id, article);
  });
  // 긴 음원 하나를 여러 편이 나눠 쓰면 첫 편의 번호로 부른다. 그래야 기기에 한 번만 저장한다.
  const tracks = new Map<string, string>();
  const inOrder = [...articles.values()].sort((a, b) => a.book - b.book || a.no - b.no);
  for (const { id } of inOrder) {
    const file = audio.get(id);
    if (file && !tracks.has(file)) tracks.set(file, id);
  }
  return {
    articles: inOrder
      .map((article) => ({
        ...article,
        track: tracks.get(audio.get(article.id) ?? "") ?? article.id,
        lines: [...article.lines].sort(([a], [b]) => a - b).map(([, line]) => line),
      })),
    skipped,
    audio,
  };
}

/** 문제를 그 물음이 있는 편에 붙인다. 글을 읽지 못했거나 보기가 맞지 않는 문제는 빼고 알린다. */
export function withQuestions(table: ListeningTable, [header = [], ...rows]: readonly Cell[][]): ListeningTable {
  const wrong = QUESTION_COLUMNS.filter((name, index) => String(header[index] ?? "").trim() !== name);
  if (wrong.length > 0) {
    throw new StoreError("corrupt_data", `${QUESTIONS} 탭의 첫 행이 명세서와 달라요: ${wrong.join(", ")}`);
  }
  const articles = new Map(table.articles.map((article) => [article.id, article]));
  const found = new Map<string, ListenQuestion>();
  const skipped = [...table.skipped];
  rows.forEach((cells, index) => {
    if (cells.every((cell) => String(cell).trim() === "")) return;
    const text = (name: QuestionColumn) => String(cells[QUESTION_COLUMNS.indexOf(name)] ?? "").trim();
    if (text("archived").toLowerCase() === "true") return;
    const line_id = text("line_id");
    const key = parseLineId(line_id);
    const article = key ? articles.get(articleIdOf(key)) : undefined;
    const asked = article?.lines.find((line) => line.line_id === line_id && line.role === "Q");
    const part = article ? toeicPartOf(article) : null;
    const choices = ([text("a"), text("b"), text("c"), text("d")] as const).filter(Boolean);
    const answer = (LETTERS as readonly string[]).indexOf(text("answer").toUpperCase());
    const evidence = text("evidence").split(/[\s,]+/).filter(Boolean);
    const problems = [
      ...(asked && !found.has(line_id) ? [] : ["line_id"]),
      ...(part === 2 ? (choices.length === 0 ? [] : ["a~d"]) : new Set(choices).size === 4 ? [] : ["a~d"]),
      ...(answer >= 0 && answer < (part === 2 ? 3 : 4) ? [] : ["answer"]),
      ...(evidence.every((id) => article?.lines.some((line) => line.line_id === id)) ? [] : ["evidence"]),
    ];
    if (problems.length > 0) {
      skipped.push({ row: index + 2, problem: `${QUESTIONS} 탭에 비었거나 맞지 않는 칸이 있어요: ${problems.join(", ")}` });
      return;
    }
    found.set(line_id, { line_id, choices, answer, evidence, graphic: text("graphic"), note: text("note") });
  });
  return {
    ...table,
    skipped,
    articles: table.articles.map((article) => ({
      ...article,
      questions: article.lines.flatMap(({ line_id }) => found.get(line_id) ?? []),
    })),
  };
}

/** 탭이 아직 없으면 null */
async function readTab(client: SheetsClient, tab: typeof TAB | typeof QUESTIONS): Promise<Cell[][] | null> {
  try {
    return (await client.batchGet([tab]))[0];
  } catch (error) {
    if (error instanceof StoreError && error.code === "not_initialized") return null;
    throw error;
  }
}

/** listening 탭이 없으면 null. 듣기나 문제를 넣기 전에도 앱은 그대로 쓸 수 있어야 한다. */
export async function loadListeningTable(client: SheetsClient): Promise<ListeningTable | null> {
  const [lines, questions] = await Promise.all([readTab(client, TAB), readTab(client, QUESTIONS)]);
  if (!lines) return null;
  const table = readListeningTable(lines);
  return questions ? withQuestions(table, questions) : table;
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
