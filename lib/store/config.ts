import "server-only";
import { readEnv } from "@/lib/env";
import { StoreError } from "./errors";
import type { SheetsConfig } from "./sheets/client";

/**
 * 어느 시트를 쓸지 정하는 유일한 곳 (명세서 13.2).
 * Vercel에 배포된 운영 환경만 실제용 시트를 쓰고, 그 밖에는 모두 테스트용 시트를 쓴다.
 * 맥에서도 `npm run build`와 `npm start`는 NODE_ENV가 production이라 NODE_ENV로 나누지 않는다.
 */
function sheetVariable(): "SHEET_ID" | "TEST_SHEET_ID" {
  return process.env.VERCEL === "1" && process.env.VERCEL_ENV === "production"
    ? "SHEET_ID"
    : "TEST_SHEET_ID";
}

/**
 * .env 파일은 따옴표를 떼고 읽지만, Vercel의 값 칸에 그 줄을 붙여 넣으면 따옴표까지 값이 된다.
 * 줄바꿈은 `\n` 글자와 실제 줄바꿈을 모두 받는다.
 */
function readPrivateKey(value: string): string {
  return value.replace(/^(["'])([^]*)\1$/, "$2").replaceAll("\\n", "\n");
}

export interface SheetTarget extends SheetsConfig {
  /** 고른 시트의 환경변수 이름. 안내 문장에 쓴다. */
  variable: "SHEET_ID" | "TEST_SHEET_ID";
}

/** 고른 시트의 값이 비어 있으면 다른 시트로 넘어가지 않고 오류를 낸다. */
export function getSheetTarget(): SheetTarget {
  const variable = sheetVariable();
  let env;
  try {
    env = readEnv(["GOOGLE_SERVICE_ACCOUNT_EMAIL", "GOOGLE_PRIVATE_KEY", variable]);
  } catch (error) {
    // 빈 변수의 이름만 들어 있는 문장이다. 값은 들어 있지 않다.
    throw new StoreError("not_initialized", (error as Error).message);
  }
  return {
    variable,
    clientEmail: env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    privateKey: readPrivateKey(env.GOOGLE_PRIVATE_KEY),
    spreadsheetId: env[variable],
  };
}
