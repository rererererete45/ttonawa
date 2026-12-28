import "server-only";
import { StoreError } from "@/lib/store/errors";
import type { SheetsClient } from "@/lib/store/sheets/client";
import { toKstIso } from "@/lib/store/time";
import { loadWordTable, toWordRow, type WordTable } from "@/lib/store/words";
import { SOURCE_BOOKS, type SourceWord } from "./source";

/** 요청 하나에 넣는 행 수. 요청마다 전부 들어가거나 전혀 들어가지 않는다. */
const BATCH_SIZE = 1000;

const countByBook = (words: readonly SourceWord[]): string =>
  SOURCE_BOOKS.map(
    ({ book }) => `${book} ${words.filter((word) => word.book === book).length}개`,
  ).join(", ");

function duplicateIds(table: WordTable): string[] {
  return [...table.rowsById].filter(([, rows]) => rows.length > 1).map(([id]) => id);
}

function reportSkipped({ missingId, problems }: WordTable, print: (line: string) => void) {
  if (missingId > 0) {
    print(`word_id가 비어 있어 건너뛴 행: ${missingId}개. 고치거나 지우지 않았습니다.`);
  }
  if (problems.length > 0) {
    const rows = problems.slice(0, 5).map(({ row, problem }) => `${row}행(${problem})`);
    const more = problems.length > 5 ? ` 외 ${problems.length - 5}개` : "";
    print(`읽을 수 없는 행: ${rows.join(", ")}${more}`);
  }
}

async function importWords(
  client: SheetsClient,
  source: readonly SourceWord[],
  print: (line: string) => void,
  now: () => number,
): Promise<void> {
  print(`원본: ${countByBook(source)}, 합계 ${source.length}개`);
  print("이미 있는 word_id는 시트에서 고친 내용까지 그대로 둡니다.");
  print("시트에서 행을 지운 원본 단어는 다시 들어갑니다. 빼고 싶으면 지우지 말고 archived를 TRUE로 바꾸세요.");

  const before = await loadWordTable(client);
  const repeated = duplicateIds(before);
  if (repeated.length > 0) {
    throw new StoreError(
      "corrupt_data",
      `words 탭에 겹친 word_id가 있어 아무것도 쓰지 않았습니다: ${repeated.slice(0, 5).join(", ")}${repeated.length > 5 ? ` 외 ${repeated.length - 5}개` : ""}`,
    );
  }

  const missing = source.filter(({ word_id }) => !before.rowsById.has(word_id));
  print(`이미 있음: ${source.length - missing.length}개, 새로 넣을 단어: ${missing.length}개`);
  const updated_at = toKstIso(now());
  for (let start = 0; start < missing.length; start += BATCH_SIZE) {
    const batch = missing.slice(start, start + BATCH_SIZE);
    await client.append(
      "words",
      batch.map((word) =>
        toWordRow(before.columns, { ...word, memo: "", archived: false, updated_at }),
      ),
    );
    print(`넣음: ${start + batch.length}/${missing.length}`);
  }

  // 쓴 것을 믿지 않고 시트를 다시 읽어 센다.
  const after = missing.length > 0 ? await loadWordTable(client) : before;
  const present = source.filter(({ word_id }) => after.rowsById.get(word_id)?.length === 1);
  print(`시트에서 확인: ${countByBook(present)}, 합계 ${present.length}개`);
  const others = [...after.rowsById.keys()].length - present.length;
  if (others > 0) print(`원본에 없는 단어: ${others}개. 건드리지 않았습니다.`);
  reportSkipped(after, print);
  if (present.length !== source.length || duplicateIds(after).length > 0) {
    throw new StoreError(
      "corrupt_data",
      "시트의 단어가 원본과 맞지 않습니다. 빠지거나 겹친 word_id가 있습니다.",
    );
  }
  print(`확인을 마쳤습니다. 새로 넣은 단어: ${missing.length}개`);
}

/** 빠진 단어만 넣는다. 중간에 끊겨도 다시 실행하면 이어서 채운다. 종료 코드를 돌려준다. */
export async function runWordsImport(
  client: SheetsClient,
  source: readonly SourceWord[],
  print: (line: string) => void,
  now: () => number = Date.now,
): Promise<0 | 1> {
  try {
    await importWords(client, source, print, now);
    return 0;
  } catch (error) {
    if (!(error instanceof StoreError)) throw error;
    print(
      error.code === "write_unknown"
        ? "일부 단어가 저장됐는지 확인하지 못했습니다. 1분쯤 뒤에 같은 명령을 다시 실행하면 빠진 단어만 채웁니다."
        : error.message,
    );
    return 1;
  }
}
