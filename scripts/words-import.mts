// 원본 암기장의 단어를 words 탭에 넣는다. `npm run words:import`로 실행한다.
import { readFile } from "node:fs/promises";
import { getSheetTarget } from "@/lib/store/config";
import { StoreError } from "@/lib/store/errors";
import { SheetsClient } from "@/lib/store/sheets/client";
import { runWordsImport } from "@/lib/words/import";
import { readSource, SourceError } from "@/lib/words/source";

const SOURCE = "data/2026_업무현황_시트.html";

try {
  const html = await readFile(SOURCE, "utf8").catch(() => {
    throw new SourceError([`${SOURCE} 파일이 없습니다.`]);
  });
  // 원본 검사에서 틀리면 시트에 접속하지도 않는다.
  const words = readSource(html);
  const target = getSheetTarget();
  console.log(`${target.variable}의 시트를 씁니다.`);
  // 한 번에 1,000행을 쓰므로 화면에서 쓸 때보다 오래 기다린다.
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
