import { describe, expect, test } from "vitest";
import { canSignIn, isAllowedEmail, safeCallbackUrl } from "@/lib/auth/rules";

const OWNER = "owner@example.com";

describe("canSignIn", () => {
  test.each([
    ["허용 이메일", OWNER, true, OWNER, true],
    ["대소문자와 공백 차이", " Owner@Example.COM ", true, "\towner@EXAMPLE.com\n", true],
    ["다른 이메일", "other@example.com", true, OWNER, false],
    ["허용 이메일을 포함한 다른 이메일", `x${OWNER}`, true, OWNER, false],
    ["확인되지 않은 이메일", OWNER, false, OWNER, false],
    ["확인 여부가 없음", OWNER, undefined, OWNER, false],
    ["확인 여부가 문자열", OWNER, "true", OWNER, false],
    ["ALLOWED_EMAIL이 빈 값", OWNER, true, "", false],
    ["ALLOWED_EMAIL이 공백", OWNER, true, "  ", false],
    ["ALLOWED_EMAIL이 없음", OWNER, true, undefined, false],
    ["양쪽 모두 빈 값", "", true, "", false],
  ])("%s", (_name, email, email_verified, allowed, expected) => {
    expect(canSignIn({ email, email_verified }, allowed)).toBe(expected);
  });

  test("프로필이 없으면 거부한다", () => {
    expect(canSignIn(undefined, OWNER)).toBe(false);
  });
});

test("이메일이 없는 세션은 거부한다", () => {
  expect(isAllowedEmail(undefined, OWNER)).toBe(false);
  expect(isAllowedEmail(null, undefined)).toBe(false);
});

describe("safeCallbackUrl", () => {
  const BASE = "http://localhost:3001";
  const HOME = `${BASE}/`;

  test.each([
    [undefined, HOME],
    ["/words?x=1", `${BASE}/words?x=1`],
    [`${BASE}/words`, `${BASE}/words`],
    ["https://evil.example/", HOME],
    ["//evil.example", HOME],
    ["/\\evil.example", HOME],
    ["http://localhost:3001.evil.example/", HOME],
    ["http://localhost:4000/", HOME],
    ["javascript:alert(1)", HOME],
    ["http://", HOME],
    // 경로가 //로 시작해도 전체 주소라서 이 앱 안에 머문다.
    ["/.//evil.example", `${BASE}//evil.example`],
  ])("%s", (url, expected) => {
    expect(safeCallbackUrl(url, BASE)).toBe(expected);
  });
});
