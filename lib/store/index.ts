// 시트에 접근하는 코드는 모두 이 모듈로 쓴다. 서버에서만 불러올 수 있다.
import "server-only";
import { getSheetTarget } from "./config";
import { SheetsClient } from "./sheets/client";

export { StoreError } from "./errors";
export type { StoreErrorCode } from "./errors";

let client: SheetsClient | undefined;

/** 처음 부를 때 환경변수를 검사한다. 접근 토큰을 재사용하도록 하나만 만든다. */
export function getSheetsClient(): SheetsClient {
  return (client ??= new SheetsClient(getSheetTarget()));
}
