import "server-only";
import { StoreError } from "@/lib/store/errors";
import { loadQuestionTable, toQuestionRow, type QuestionTable } from "@/lib/store/questions";
import { TAB_COLUMNS } from "@/lib/store/schema";
import type { SheetsClient } from "@/lib/store/sheets/client";
import { toKstIso } from "@/lib/time";
import { KIND_NAMES, KINDS, type Question } from "./rules";

/** 요청 하나에 넣는 행 수. 요청마다 전부 들어가거나 전혀 들어가지 않는다. */
const BATCH_SIZE = 250;
const TAB = "questions";

const repeatedIds = ({ rowsById }: QuestionTable): string[] =>
  [...rowsById].filter(([, rows]) => rows.length > 1).map(([id]) => id);

async function importQuestions(
  client: SheetsClient, source: readonly Question[], print: (line: string) => void, now: () => number,
): Promise<void> {
  print(`원본: ${source.length}문제, Day 1~30에 하루 24~25문제`);
  print(KINDS.map((kind) => `${KIND_NAMES[kind]} ${source.filter((each) => each.kind === kind).length}`).join(", "));
  let before = await loadQuestionTable(client);
  if (!before) {
    const { tabs } = await client.describe();
    await client.createTabs([{ title: TAB, header: TAB_COLUMNS[TAB] }], tabs.map(({ id }) => id));
    print("questions 탭을 만들었습니다.");
    before = await loadQuestionTable(client);
  }
  if (!before || repeatedIds(before).length > 0) {
    throw new StoreError("corrupt_data", "questions 탭에 겹친 번호가 있어 아무것도 쓰지 않았습니다.");
  }

  const known = before.rowsById;
  const missing = source.filter(({ question_id }) => !known.has(question_id));
  print(`이미 있음: ${source.length - missing.length}문제, 새로 넣을 문제: ${missing.length}문제`);
  print("이미 있는 문제는 시트에서 고친 내용까지 그대로 둡니다.");
  const updated_at = toKstIso(now());
  for (let start = 0; start < missing.length; start += BATCH_SIZE) {
    const batch = missing.slice(start, start + BATCH_SIZE);
    await client.append(TAB, batch.map((question) => toQuestionRow(question, updated_at)));
    print(`넣음: ${start + batch.length}/${missing.length}`);
  }

  // 쓴 것을 믿지 않고 시트를 다시 읽어 센다.
  const after = missing.length > 0 ? await loadQuestionTable(client) : before;
  const present = source.filter(({ question_id }) => after?.rowsById.get(question_id)?.length === 1);
  print(`시트에서 확인: ${present.length}문제, 읽을 수 있는 문제: ${after?.questions.length ?? 0}문제`);
  if (after && after.skipped.length > 0) {
    print(`읽을 수 없는 행: ${after.skipped.slice(0, 5).map(({ row, problem }) => `${row}행(${problem})`).join(", ")}`);
  }
  if (!after || present.length !== source.length || repeatedIds(after).length > 0 || after.skipped.length > 0) {
    throw new StoreError("corrupt_data", "시트의 문제가 원본과 맞지 않습니다. 빠지거나 겹치거나 읽을 수 없는 행이 있습니다.");
  }
  print(`확인을 마쳤습니다. 새로 넣은 문제: ${missing.length}문제`);
}

/** 빠진 문제만 넣는다. 중간에 끊겨도 다시 실행하면 이어서 채운다. 종료 코드를 돌려준다. */
export async function runQuestionsImport(
  client: SheetsClient,
  source: readonly Question[],
  print: (line: string) => void,
  now: () => number = Date.now,
): Promise<0 | 1> {
  try {
    await importQuestions(client, source, print, now);
    return 0;
  } catch (error) {
    if (!(error instanceof StoreError)) throw error;
    print(
      error.code === "write_unknown"
        ? "저장됐는지 확인하지 못했습니다. 1분쯤 뒤에 같은 명령을 다시 실행하면 빠진 문제만 채웁니다."
        : error.message,
    );
    return 1;
  }
}
