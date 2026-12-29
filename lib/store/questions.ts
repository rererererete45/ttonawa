import "server-only";
import {
  KIND_NAMES, KINDS, LETTERS, parseQuestionId, partOf, PRACTICE_DAYS, promptOf, readTerms, writeTerms,
  type Question, type QuestionsResponse,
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
