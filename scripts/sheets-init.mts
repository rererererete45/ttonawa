// 명세서 8장의 탭 5개를 만든다. `npm run sheets:init`으로 실행한다.
import { getSheetTarget } from "@/lib/store/config";
import { StoreError } from "@/lib/store/errors";
import { SheetsClient } from "@/lib/store/sheets/client";
import { runSheetsInit } from "@/lib/store/sheets/init";

try {
  const target = getSheetTarget();
  console.log(`${target.variable}의 시트를 씁니다.`);
  process.exitCode = await runSheetsInit(new SheetsClient(target), console.log);
} catch (error) {
  // 예상하지 못한 오류에는 무엇이 들어 있을지 몰라 내용을 찍지 않는다.
  console.error(error instanceof StoreError ? error.message : "예상하지 못한 오류가 났습니다.");
  process.exitCode = 1;
}
