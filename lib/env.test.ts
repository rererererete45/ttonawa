import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { getAuthEnv, getAuthSetupMessage } from "@/lib/env";

const AUTH = {
  AUTH_SECRET: "fake-secret",
  AUTH_GOOGLE_ID: "fake-id",
  AUTH_GOOGLE_SECRET: "fake-google-secret",
  ALLOWED_EMAIL: "owner@example.com",
  NEXTAUTH_URL: "http://localhost:3001",
};

beforeEach(() => {
  vi.stubEnv("VERCEL", undefined);
  for (const [name, value] of Object.entries(AUTH)) vi.stubEnv(name, value);
});
afterEach(() => vi.unstubAllEnvs());

test("모두 있으면 앞뒤 공백을 떼고 읽는다", () => {
  vi.stubEnv("AUTH_SECRET", " fake-secret ");
  expect(getAuthEnv()).toEqual(AUTH);
  expect(getAuthSetupMessage()).toBeNull();
});

test("빈 변수의 이름만 알리고 값은 드러내지 않는다", () => {
  vi.stubEnv("AUTH_SECRET", undefined);
  vi.stubEnv("ALLOWED_EMAIL", "   ");
  expect(() => getAuthEnv()).toThrow(
    /^환경변수가 비어 있습니다: AUTH_SECRET, ALLOWED_EMAIL$/,
  );
  for (const value of Object.values(AUTH)) {
    expect(getAuthSetupMessage()).not.toContain(value);
  }
});

test.each([
  [undefined, "http://localhost:3001", true],
  [undefined, "https://app.example", true],
  [undefined, "app.example", false],
  [undefined, "ftp://app.example", false],
  ["1", "http://localhost:3001", false],
  ["1", "https://app.example", true],
])("VERCEL=%s에서 앱 주소 %s: 받는가 %s", (vercel, url, accepted) => {
  vi.stubEnv("VERCEL", vercel);
  vi.stubEnv("NEXTAUTH_URL", url);
  const message = getAuthSetupMessage();
  if (accepted) expect(message).toBeNull();
  else expect(message).toContain("NEXTAUTH_URL");
});
