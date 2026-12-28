import { readdirSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { getSheetTarget } from "./config";

beforeEach(() => {
  vi.stubEnv("GOOGLE_SERVICE_ACCOUNT_EMAIL", "bot@example.com");
  vi.stubEnv("GOOGLE_PRIVATE_KEY", "fake-line-1\\nfake-line-2");
  vi.stubEnv("SHEET_ID", "fake-real");
  vi.stubEnv("TEST_SHEET_ID", "fake-test");
});
afterEach(() => vi.unstubAllEnvs());

function setPlace(vercel?: string, vercelEnv?: string, nodeEnv = "test") {
  vi.stubEnv("VERCEL", vercel);
  vi.stubEnv("VERCEL_ENV", vercelEnv);
  vi.stubEnv("NODE_ENV", nodeEnv);
}

describe("시트 선택", () => {
  test.each([
    ["맥 개발 서버", undefined, undefined, "development", "fake-test"],
    ["맥에서 빌드해 켠 앱", undefined, undefined, "production", "fake-test"],
    ["맥에서 VERCEL_ENV만 있음", undefined, "production", "production", "fake-test"],
    ["Vercel인데 환경 이름이 없음", "1", undefined, "production", "fake-test"],
    ["vercel dev", "1", "development", "development", "fake-test"],
    ["Vercel 미리보기", "1", "preview", "production", "fake-test"],
    ["Vercel 운영", "1", "production", "production", "fake-real"],
    ["Vercel 운영, NODE_ENV와 무관", "1", "production", "development", "fake-real"],
  ])("%s", (_name, vercel, vercelEnv, nodeEnv, expected) => {
    setPlace(vercel, vercelEnv, nodeEnv);
    expect(getSheetTarget().spreadsheetId).toBe(expected);
  });

  test.each([undefined, "", "  "])("고른 시트가 %j이면 다른 시트로 넘어가지 않는다", (empty) => {
    setPlace();
    vi.stubEnv("TEST_SHEET_ID", empty);
    expect(() => getSheetTarget()).toThrow(/^환경변수가 비어 있습니다: TEST_SHEET_ID$/);

    setPlace("1", "production");
    vi.stubEnv("TEST_SHEET_ID", "fake-test");
    vi.stubEnv("SHEET_ID", empty);
    expect(() => getSheetTarget()).toThrow(/^환경변수가 비어 있습니다: SHEET_ID$/);
  });

  test("다른 코드는 시트 ID 환경변수를 직접 읽지 않는다", () => {
    const readers = ["app", "lib", "scripts"]
      .flatMap((root) =>
        readdirSync(root, { recursive: true, encoding: "utf8" }).map((path) => `${root}/${path}`),
      )
      .concat("proxy.ts", "next.config.ts")
      .filter((path) => /\.m?tsx?$/.test(path) && !/\.test\.tsx?$/.test(path))
      .filter((path) => readFileSync(path, "utf8").includes("SHEET_ID"));
    expect(readers).toEqual(["lib/store/config.ts"]);
  });
});

test("비밀키의 \\n을 줄바꿈으로 바꾸고, 빈 변수는 이름만 알린다", () => {
  setPlace();
  expect(getSheetTarget().privateKey).toBe("fake-line-1\nfake-line-2");
  vi.stubEnv("GOOGLE_PRIVATE_KEY", "");
  expect(() => getSheetTarget()).toThrow(/^환경변수가 비어 있습니다: GOOGLE_PRIVATE_KEY$/);
});
