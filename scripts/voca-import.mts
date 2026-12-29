// 비밀과외 VOCA를 words 탭에 E책으로 넣는다. `npm run voca:import`로 실행한다.
import { readdir, readFile } from "node:fs/promises";
import { getSheetTarget } from "@/lib/store/config";
import { StoreError } from "@/lib/store/errors";
import { SheetsClient } from "@/lib/store/sheets/client";
import { runWordsImport } from "@/lib/words/import";
import { SourceError } from "@/lib/words/source";
import { readVoca, VOCA_FILE } from "@/lib/words/voca-source";

const FOLDER = "data";

try {
  // 맥에서 옮긴 한글 파일 이름은 자모가 풀려 있을 수 있다.
  const name = (await readdir(FOLDER).catch(() => [])).find((each) => each.normalize("NFC") === VOCA_FILE);
  if (!name) throw new SourceError([`${FOLDER}/${VOCA_FILE} 파일이 없습니다.`]);
  // 원본 검사에서 틀리면 시트에 접속하지도 않는다.
  const words = readVoca(await readFile(`${FOLDER}/${name}`));
  const target = getSheetTarget();
  console.log(`${target.variable}의 시트를 씁니다.`);
  const client = new SheetsClient(target, { requestTimeoutMs: 60_000, totalTimeoutMs: 180_000 });
  process.exitCode = await runWordsImport(client, words, console.log);
} catch (error) {
  // 예상하지 못한 오류에는 무엇이 들어 있을지 몰라 내용을 찍지 않는다.
  console.error(
    error instanceof StoreError || error instanceof SourceError
      ? error.message
      : "예상하지 못한 오류가 났습니다.",
  );
  process.exitCode = 1;
}
