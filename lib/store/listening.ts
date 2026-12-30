import "server-only";
import {
  articleIdOf, parseAudio, parseLineId, plainOf, readLineTerms, readTimes, ROLES, toeicPartOf,
  type Article, type AudioPlace, type Line, type ListeningResponse, type ListenQuestion, type Role,
} from "@/lib/listening/rules";
import { unitName } from "@/lib/listening/shelves";
import { LETTERS } from "@/lib/practice/rules";
import { StoreError } from "./errors";
import { TAB_COLUMNS } from "./schema";
import type { Cell, SheetsClient } from "./sheets/client";

/**
 * 교재마다 탭을 따로 둘 수 있다. `listening_900`처럼 뒤에 이름을 붙이면 함께 읽는다. 교재를 더할 때
 * 있던 탭에 붙여 넣지 않고 새 탭만 넣으면 된다.
 */
const TAB = "listening";
const COLUMNS = TAB_COLUMNS[TAB];
type Column = (typeof COLUMNS)[number];
/** 토익을 넣으며 더한 열. 예전에 만든 탭에는 없을 수 있다. */
const LATER: readonly string[] = ["role", "unit"] satisfies Column[];
const QUESTIONS = "listening_questions";
const QUESTION_COLUMNS = TAB_COLUMNS[QUESTIONS];
type QuestionColumn = (typeof QUESTION_COLUMNS)[number];
const isQuestionTab = (title: string) => /^listening_questions(_[\p{L}\p{N}_ ]+)?$/u.test(title);
const isLineTab = (title: string) => /^listening(_[\p{L}\p{N}_ ]+)?$/u.test(title) && !isQuestionTab(title);

export interface ListeningTable extends Omit<ListeningResponse, "ready"> {
  /** 편마다의 드라이브 파일 번호. 화면에는 보내지 않는다. */
  audio: ReadonlyMap<string, string>;
}

/** 여러 탭의 행을 이어서 낸다. 첫 행이 명세서와 다르면 멈춘다. */
function* rowsOf<Name extends string>(
  tabs: ReadonlyMap<string, readonly Cell[][]>, columns: readonly Name[], later: readonly string[] = [],
): Generator<{ tab: string; row: number; text: (name: Name) => string }> {
  for (const [tab, [header = [], ...rows]] of tabs) {
    const wrong = columns.filter((name, index) => {
      const title = String(header[index] ?? "").trim();
      return title !== name && !(title === "" && later.includes(name));
    });
    if (wrong.length > 0) throw new StoreError("corrupt_data", `${tab} 탭의 첫 행이 명세서와 달라요: ${wrong.join(", ")}`);
    for (const [index, cells] of rows.entries()) {
      if (cells.every((cell) => String(cell).trim() === "")) continue;
      const text = (name: Name) => String(cells[columns.indexOf(name)] ?? "").trim();
      if (text("archived" as Name).toLowerCase() !== "true") yield { tab, row: index + 2, text };
    }
  }
}

/** 한 줄이 잘못돼도 나머지는 들을 수 있게, 읽지 못한 행은 건너뛰고 알린다. 제목과 어휘는 편의 첫 줄에 적는다. */
export function readListeningTable(tabs: ReadonlyMap<string, readonly Cell[][]>): ListeningTable {
  const articles = new Map<string, Omit<Article, "lines"> & { lines: Map<number, Line> }>();
  const audio = new Map<string, string>();
  const skipped: ListeningResponse["skipped"] = [];
  for (const { tab, row, text } of rowsOf<Column>(tabs, COLUMNS, LATER)) {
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
      skipped.push({ row, problem: `${tab} 탭에 비었거나 읽을 수 없는 칸이 있어요: ${problems.join(", ")}` });
      continue;
    }
    const id = articleIdOf(key!);
    const article = articles.get(id) ?? {
      id, book: key!.book, no: key!.no, section: "", unit: "", track: id, title: "", title_ko: "", terms: [],
      questions: [], lines: new Map(),
    };
    if (article.lines.has(key!.line)) {
      skipped.push({ row, problem: `${tab} 탭의 번호가 앞의 행과 겹쳐요` });
      continue;
    }
    article.lines.set(key!.line, { line_id, en, ko: text("ko"), start, end, times: text("times"), role: role as Role });
    article.section ||= text("section");
    article.unit ||= unitName(text("unit"));
    article.title ||= text("title");
    article.title_ko ||= text("title_ko");
    if (article.terms.length === 0) article.terms = readLineTerms(text("terms"));
    if (text("audio")) audio.set(id, text("audio"));
    articles.set(id, article);
  }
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
export function withQuestions(table: ListeningTable, tabs: ReadonlyMap<string, readonly Cell[][]>): ListeningTable {
  const articles = new Map(table.articles.map((article) => [article.id, article]));
  const found = new Map<string, ListenQuestion>();
  const skipped = [...table.skipped];
  for (const { tab, row, text } of rowsOf<QuestionColumn>(tabs, QUESTION_COLUMNS)) {
    const line_id = text("line_id");
    const key = parseLineId(line_id);
    const article = key ? articles.get(articleIdOf(key)) : undefined;
    const asked = article?.lines.find((line) => line.line_id === line_id && line.role === "Q");
    const part = article ? toeicPartOf(article) : null;
    const choices = ([text("a"), text("b"), text("c"), text("d")] as const).filter(Boolean);
    // `BC`처럼 적으면 둘 다 정답이다. 보기를 소리로만 듣는 Part 2에만 있다.
    const [answer = -1, ...also] = [...text("answer").toUpperCase().replace(/[\s,]/g, "")].map((letter) => (LETTERS as readonly string[]).indexOf(letter));
    const evidence = text("evidence").split(/[\s,]+/).filter(Boolean);
    const problems = [
      ...(asked && !found.has(line_id) ? [] : ["line_id"]),
      ...(part === 2 ? (choices.length === 0 ? [] : ["a~d"]) : new Set(choices).size === 4 ? [] : ["a~d"]),
      ...([answer, ...also].every((at) => at >= 0 && at < (part === 2 ? 3 : 4)) && (part === 2 || also.length === 0) ? [] : ["answer"]),
      ...(evidence.every((id) => article?.lines.some((line) => line.line_id === id)) ? [] : ["evidence"]),
    ];
    if (problems.length > 0) {
      skipped.push({ row, problem: `${tab} 탭에 비었거나 맞지 않는 칸이 있어요: ${problems.join(", ")}` });
      continue;
    }
    found.set(line_id, { line_id, choices, answer, also, evidence, graphic: text("graphic"), note: text("note") });
  }
  return {
    ...table,
    skipped,
    articles: table.articles.map((article) => ({
      ...article,
      questions: article.lines.flatMap(({ line_id }) => found.get(line_id) ?? []),
    })),
  };
}

/** 듣기의 탭들. 넣은 순서와 상관없이 이름 순서로 읽는다. */
async function findTabs(client: SheetsClient): Promise<{ lines: string[]; questions: string[] }> {
  const titles = (await client.describe()).tabs.map(({ title }) => title).sort();
  return { lines: titles.filter(isLineTab), questions: titles.filter(isQuestionTab) };
}

/** listening 탭이 없으면 null. 듣기나 문제를 넣기 전에도 앱은 그대로 쓸 수 있어야 한다. */
export async function loadListeningTable(client: SheetsClient): Promise<ListeningTable | null> {
  const { lines, questions } = await findTabs(client);
  if (lines.length === 0) return null;
  // 교재가 늘면 한 번에 다 받기에는 크다. 탭마다 나눠 함께 받아서, 가장 큰 탭 하나의 시간만 걸리게 한다.
  const values = await Promise.all([...lines, ...questions].map((tab) => client.batchGet([tab])));
  const read = new Map([...lines, ...questions].map((tab, index) => [tab, values[index][0]]));
  const pick = (tabs: readonly string[]) => new Map(tabs.map((tab) => [tab, read.get(tab)!]));
  return withQuestions(readListeningTable(pick(lines)), pick(questions));
}

/** 시트에서 읽은 음원의 자리를 이만큼 기억한다. 문제 25개를 섞어 풀면 음원을 스물다섯 번 부르는데, 그때마다 시트를 읽지 않는다. */
const PLACES_MS = 10 * 60_000;
const known = new WeakMap<SheetsClient, { readAt: number; places: Promise<ReadonlyMap<string, AudioPlace>> }>();

async function readPlaces(client: SheetsClient): Promise<ReadonlyMap<string, AudioPlace>> {
  const { lines } = await findTabs(client);
  const column = (tab: string, name: Column) => ({ tab, column: COLUMNS.indexOf(name) });
  const columns = lines.length === 0
    ? [] : await client.batchGet(lines.flatMap((tab) => [column(tab, "line_id"), column(tab, "audio")]));
  const places = new Map<string, AudioPlace>();
  for (let at = 0; at < columns.length; at += 2) {
    const [ids, files] = [columns[at], columns[at + 1]];
    ids.forEach(([cell], index) => {
      const key = parseLineId(String(cell ?? "").trim());
      const place = key && parseAudio(String(files[index]?.[0] ?? ""));
      if (key && place && !places.has(articleIdOf(key))) places.set(articleIdOf(key), place);
    });
  }
  return places;
}

/** 그 편의 음원만 준다. 시트에 적히지 않은 파일은 주소를 알아도 받을 수 없다. */
export async function audioOf(client: SheetsClient, id: string): Promise<AudioPlace> {
  const read = () => {
    const started = { readAt: Date.now(), places: readPlaces(client) };
    known.set(client, started);
    // 읽지 못한 것은 기억하지 않는다.
    started.places.catch(() => known.get(client) === started && known.delete(client));
    return started.places;
  };
  // 함께 온 요청은 먼저 시작한 읽기를 나눠 쓴다.
  const kept = known.get(client);
  const isFresh = kept !== undefined && Date.now() - kept.readAt < PLACES_MS;
  // 기억한 것에 없으면 그사이 시트에 넣은 편일 수 있어 다시 읽는다.
  const place = (isFresh ? (await kept.places).get(id) : undefined) ?? (await read()).get(id);
  if (!place) throw new StoreError("not_found", "이 편의 음원이 시트에 적혀 있지 않아요.");
  return place;
}
