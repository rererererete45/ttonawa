// 문제집 세 파일의 문제를 questions 탭에 넣는다. `npm run questions:import`로 실행한다.
import { readdir, readFile } from "node:fs/promises";
import { runQuestionsImport } from "@/lib/practice/import";
import { BOOKS, readQuestions } from "@/lib/practice/source";
import type { SetCode } from "@/lib/practice/rules";
import { getSheetTarget } from "@/lib/store/config";
import { StoreError } from "@/lib/store/errors";
import { SheetsClient } from "@/lib/store/sheets/client";
import { SourceError } from "@/lib/words/source";

const FOLDER = "data";

try {
  // 맥에서 옮긴 한글 파일 이름은 자모가 풀려 있을 수 있다.
  const names = await readdir(FOLDER).catch(() => []);
  const found = BOOKS.map(({ set, file }) => ({ set, file, name: names.find((each) => each.normalize("NFC") === file) }));
  const missing = found.filter(({ name }) => !name);
  if (missing.length > 0) throw new SourceError(missing.map(({ file }) => `${FOLDER}/${file} 파일이 없습니다.`));
  const files = Object.fromEntries(
    await Promise.all(found.map(async ({ set, name }) => [set, await readFile(`${FOLDER}/${name}`)] as const)),
  ) as Record<SetCode, Buffer>;
  // 원본 검사에서 틀리면 시트에 접속하지도 않는다.
  const questions = readQuestions(files);
  const target = getSheetTarget();
  console.log(`${target.variable}의 시트를 씁니다.`);
  const client = new SheetsClient(target, { requestTimeoutMs: 60_000, totalTimeoutMs: 180_000 });
  process.exitCode = await runQuestionsImport(client, questions, console.log);
} catch (error) {
  // 예상하지 못한 오류에는 무엇이 들어 있을지 몰라 내용을 찍지 않는다.
  console.error(
    error instanceof StoreError || error instanceof SourceError
      ? error.message
      : "예상하지 못한 오류가 났습니다.",
  );
  process.exitCode = 1;
}
