import "server-only";
import {
  inOrder, isAddedSet, KIND_NAMES, KINDS, LETTERS, parseQuestionId, partOf, PRACTICE_DAYS, promptOf, readTerms, writeTerms,
  type Kind, type Question, type QuestionsResponse,
} from "@/lib/practice/rules";
import { StoreError } from "./errors";
import { TAB_COLUMNS } from "./schema";
import type { Cell, SheetsClient } from "./sheets/client";

const TAB = "questions";
const COLUMNS = TAB_COLUMNS[TAB];
type Column = (typeof COLUMNS)[number];

export interface QuestionTable extends Omit<QuestionsResponse, "ready"> {
  /** 번호 칸의 글자별 행 번호. 형식이 틀리거나 겹친 것도 들어 있다. */
  rowsById: ReadonlyMap<string, readonly number[]>;
}

/** 시트에서 한 줄이 잘못돼도 나머지 문제는 풀 수 있게, 읽지 못한 행은 건너뛰고 알린다. */
export function readQuestionTable([header = [], ...rows]: readonly Cell[][]): QuestionTable {
  const wrong = COLUMNS.filter((name, index) => String(header[index] ?? "").trim() !== name);
  if (wrong.length > 0) {
    throw new StoreError(
      "corrupt_data",
      `questions 탭의 첫 행이 명세서와 달라요: ${wrong.join(", ")}`,
    );
  }
  const questions: Question[] = [];
  const skipped: QuestionsResponse["skipped"] = [];
  const rowsById = new Map<string, number[]>();
  rows.forEach((cells, index) => {
    const row = index + 2;
    if (cells.every((cell) => String(cell).trim() === "")) return;
    const text = (name: Column) => String(cells[COLUMNS.indexOf(name)] ?? "").trim();
    const question_id = text("question_id");
    const known = rowsById.get(question_id);
    if (known) {
      known.push(row);
      skipped.push({ row, problem: `번호가 ${known[0]}행과 겹쳐요` });
      return;
    }
    rowsById.set(question_id, [row]);

    const [day, no] = [Number(text("day")), Number(text("no"))];
    const kind = KINDS.find((each) => KIND_NAMES[each] === text("kind"));
    const answer = LETTERS.findIndex((letter) => letter === text("answer"));
    const options: Question["options"] = [text("a"), text("b"), text("c"), text("d")];
    const question = text("question").replace(/\r\n?/g, "\n");
    const archived = { true: true, false: false, "": false }[text("archived").toLowerCase()];
    const problems = [
      ...(parseQuestionId(question_id) ? [] : ["question_id"]),
      ...(Number.isInteger(day) && day >= 1 && day <= PRACTICE_DAYS ? [] : ["day"]),
      ...(Number.isInteger(no) && no >= 1 ? [] : ["no"]),
      ...(kind ? [] : ["kind"]),
      ...(promptOf(question) ? [] : ["question"]),
      ...LETTERS.flatMap((letter, at) => (options[at] ? [] : [letter.toLowerCase()])),
      ...(answer >= 0 ? [] : ["answer"]),
      ...(archived === undefined ? ["archived"] : []),
    ];
    if (problems.length > 0) {
      skipped.push({ row, problem: `비었거나 읽을 수 없는 칸이 있어요: ${problems.join(", ")}` });
      return;
    }
    questions.push({
      question_id, day, no, kind: kind!, text: question, options, answer,
      ko: text("ko"), note: text("note"), terms: readTerms(text("terms")), archived: archived!,
    });
  });
  questions.sort((a, b) => a.day - b.day || a.no - b.no || (a.question_id < b.question_id ? -1 : 1));
  return { questions, skipped, rowsById };
}

/** 더한 문제집의 머리글. 한글로 적어도 되고 순서는 상관없다. */
const TITLES = {
  day: ["day"], no: ["no", "번호"], kind: ["kind", "유형"], question: ["question", "문제"], a: ["a"], b: ["b"], c: ["c"], d: ["d"],
  answer: ["answer", "정답"], ko: ["ko", "해석"], note: ["note", "해설"], terms: ["terms", "어휘"], archived: ["archived", "보관"],
} as const;
type Title = keyof typeof TITLES;
const NEEDED = ["day", "no", "question", "a", "b", "c", "d", "answer"] as const satisfies readonly Title[];
const PREFIX = "questions_";

/** 탭의 이름에서 문제집을 알아낸다. 띄어쓰기와 기호는 _로 바꾼다. 문제집의 탭이 아니면 null */
export function setOfTab(title: string): string | null {
  if (!title.startsWith(PREFIX)) return null;
  const name = title.slice(PREFIX.length).normalize("NFC").trim().replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_|_$/g, "");
  return isAddedSet(name) ? name : null;
}

/** 유형을 비우면 문제의 모양으로 안다. Part 5는 무엇을 묻는지 모양만으로 알 수 없어 적어야 한다. */
function kindOf(name: string, text: string): Kind | null {
  const plain = (each: string) => each.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const kind = KINDS.find((each) => plain(KIND_NAMES[each]) === plain(name));
  if (kind || name) return kind ?? null;
  const prompt = promptOf(text);
  return prompt?.ask ? "reading" : prompt?.target ? "part7" : null;
}

/**
 * `questions_이름` 탭 하나. 번호를 적지 않아도 되게 이름과 day, no로 번호를 만든다. 지문 하나에 문제가 여럿이면 지문은
 * 첫 문제에만 적고, 나머지는 `[Q] 묻는 말`만 적으면 된다.
 */
export function readAddedSet(set: string, tab: string, [header = [], ...rows]: readonly Cell[][]): Omit<QuestionTable, "rowsById"> {
  const titles = header.map((cell) => String(cell).normalize("NFC").trim().toLowerCase());
  const at = new Map((Object.keys(TITLES) as Title[]).map((name) => [name, titles.findIndex((title) => (TITLES[name] as readonly string[]).includes(title))]));
  const missing = NEEDED.filter((name) => at.get(name)! < 0);
  const skipped: QuestionsResponse["skipped"] = [];
  const skip = (row: number, problem: string) => skipped.push({ row, problem: `${tab} 탭: ${problem}` });
  if (missing.length > 0) {
    skip(1, `첫 행에 ${missing.join(", ")} 머리글이 없어요`);
    return { questions: [], skipped };
  }
  const lines = rows.flatMap((cells, index) => {
    if (cells.every((cell) => String(cell).trim() === "")) return [];
    const text = (name: Title) => String(cells[at.get(name)!] ?? "").normalize("NFC").replace(/\r\n?/g, "\n").trim();
    return [{ row: index + 2, text, day: Number(text("day") || NaN), no: Number(text("no") || NaN) }];
  }).sort((a, b) => a.day - b.day || a.no - b.no || a.row - b.row);
  const questions = new Map<string, Question>();
  let passage = "";
  for (const { row, text, day, no } of lines) {
    const own = text("question");
    const question = own.startsWith("[Q]") && passage ? `${passage}\n${own}` : own;
    passage = /^([^]+?)\s*\[Q\]/.exec(question)?.[1] ?? passage;
    const kind = kindOf(text("kind"), question);
    const options: Question["options"] = [text("a"), text("b"), text("c"), text("d")];
    const answer = LETTERS.findIndex((letter) => letter === text("answer").toUpperCase());
    const archived = { true: true, false: false, "": false }[text("archived").toLowerCase()];
    const prompt = promptOf(question);
    const problems = [
      ...(Number.isInteger(day) && day >= 1 && day <= 99 ? [] : ["day"]),
      ...(Number.isInteger(no) && no >= 1 && no <= 999 ? [] : ["no"]),
      ...(kind ? [] : ["kind"]),
      ...(prompt && (!kind || (kind === "reading") === (prompt.ask !== undefined)) ? [] : ["question"]),
      ...LETTERS.flatMap((letter, index) => (options[index] ? [] : [letter.toLowerCase()])),
      ...(answer >= 0 ? [] : ["answer"]), ...(archived === undefined ? ["archived"] : []),
    ];
    const question_id = `${set}-${String(day).padStart(2, "0")}-${String(no).padStart(3, "0")}`;
    if (problems.length > 0) skip(row, `비었거나 읽을 수 없는 칸이 있어요: ${problems.join(", ")}`);
    else if (questions.has(question_id)) skip(row, "day와 no가 앞의 행과 같아요");
    else {
      questions.set(question_id, {
        question_id, set, day, no, kind: kind!, text: question, options, answer,
        ko: text("ko"), note: text("note"), terms: readTerms(text("terms")), archived: archived!,
      });
    }
  }
  return { questions: [...questions.values()], skipped };
}

/** 처음부터 있던 문제와 더한 문제집을 모두. 탭이 하나도 없으면 ready가 false다. */
export async function loadAllQuestions(client: SheetsClient): Promise<QuestionsResponse> {
  const [base, { tabs }] = await Promise.all([loadQuestionTable(client), client.describe()]);
  const sets = new Map(tabs.map(({ title }) => title).sort().flatMap((tab) => {
    const set = setOfTab(tab);
    return set ? [[set, tab] as const] : [];
  }));
  const values = sets.size > 0 ? await client.batchGet([...sets.values()]) : [];
  const added = [...sets].map(([set, tab], index) => readAddedSet(set, tab, values[index]));
  const all = [...(base ? [base] : []), ...added];
  return {
    questions: all.flatMap(({ questions }) => questions).sort(inOrder),
    skipped: all.flatMap(({ skipped }) => skipped),
    ready: base !== null || added.length > 0,
  };
}

/** 탭이 아직 없으면 null. 실전 문제를 넣기 전에도 앱은 그대로 쓸 수 있어야 한다. */
export async function loadQuestionTable(client: SheetsClient): Promise<QuestionTable | null> {
  let values: Cell[][];
  try {
    [values] = await client.batchGet([TAB]);
  } catch (error) {
    if (error instanceof StoreError && error.code === "not_initialized") return null;
    throw error;
  }
  return readQuestionTable(values);
}

export const toQuestionRow = (question: Question, updated_at: string): Cell[] => {
  const { question_id, day, no, kind, text, options, answer, ko, note, terms, archived } = question;
  return [
    question_id, day, no, partOf(kind), KIND_NAMES[kind], text, ...options,
    LETTERS[answer], ko, note, writeTerms(terms), archived, updated_at,
  ];
};
