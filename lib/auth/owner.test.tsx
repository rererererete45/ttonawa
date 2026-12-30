// proxy 없이 직접 불러, 화면과 API가 쓰는 검사가 스스로도 막는지 확인한다.
import type { Account, Profile, User } from "next-auth";
import { encode } from "next-auth/jwt";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import OwnerLayout from "@/app/(owner)/layout";
import HomePage from "@/app/(owner)/page";
import { ServiceWorkerProvider } from "@/app/service-worker";
import { authCookies, sessionCookieName } from "@/lib/auth/cookies";
import { getAuthOptions } from "@/lib/auth/options";
import { getOwner } from "@/lib/auth/owner";

const SECRET = "fake-secret-for-tests";
const OWNER = "owner@example.com";

const jar = vi.hoisted(() => ({ name: "", value: undefined as string | undefined }));

// 화면만 그려 본다. 앱의 길 찾기는 켜지지 않았다.
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ push: () => undefined }),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => (jar.value ? [{ name: jar.name, value: jar.value }] : []),
  }),
}));

beforeEach(() => {
  jar.name = "ttonawa.session-token";
  jar.value = undefined;
  vi.stubEnv("VERCEL", undefined);
  vi.stubEnv("AUTH_SECRET", SECRET);
  vi.stubEnv("AUTH_GOOGLE_ID", "fake-id");
  vi.stubEnv("AUTH_GOOGLE_SECRET", "fake-google-secret");
  vi.stubEnv("ALLOWED_EMAIL", OWNER);
  vi.stubEnv("NEXTAUTH_URL", "http://localhost:3001");
});
afterEach(() => vi.unstubAllEnvs());

const sessionFor = (email: string | undefined, secret = SECRET, maxAge?: number) =>
  encode({ token: { email }, secret, maxAge });

async function expectDenied() {
  expect(await getOwner()).toBeNull();
  // 하나씩 부른다. 함께 부르면 나중 것이 기다리기 전에 막혀, 처리하지 않은 오류로 센다.
  for (const open of [HomePage, () => OwnerLayout({ children: null })]) {
    await expect(open()).rejects.toMatchObject({
      digest: expect.stringContaining("NEXT_REDIRECT;replace;/signin;"),
    });
  }
}

test("허용 이메일의 세션이면 첫 화면이 열린다", async () => {
  jar.value = await sessionFor(OWNER);
  expect(await getOwner()).toEqual({ email: OWNER });
  // 서비스 워커는 맨 위 레이아웃이 준다.
  const page = <ServiceWorkerProvider>{await OwnerLayout({ children: await HomePage() })}</ServiceWorkerProvider>;
  expect(renderToStaticMarkup(page)).toContain("<h1>오늘</h1>");
});

test.each<[string, () => Promise<string | undefined>]>([
  ["쿠키 없음", async () => undefined],
  ["다른 이메일", () => sessionFor("other@example.com")],
  ["이메일 없는 세션", () => sessionFor(undefined)],
  ["다른 비밀값으로 만든 세션", () => sessionFor(OWNER, "wrong-secret")],
  ["만료된 세션", () => sessionFor(OWNER, SECRET, -60)],
  ["아무 글자", async () => "not-a-token"],
])("막는다: %s", async (_name, session) => {
  jar.value = await session();
  await expectDenied();
});

test("다른 앱이 쓰는 next-auth 기본 쿠키 이름은 보지 않는다", async () => {
  jar.name = "next-auth.session-token";
  jar.value = await sessionFor(OWNER);
  await expectDenied();
});

test("ALLOWED_EMAIL을 바꾸거나 비우면 예전 세션을 막는다", async () => {
  jar.value = await sessionFor(OWNER);
  vi.stubEnv("ALLOWED_EMAIL", "new-owner@example.com");
  await expectDenied();
  vi.stubEnv("ALLOWED_EMAIL", "");
  await expectDenied();
});

test("next-auth의 signIn 콜백이 이메일 규칙을 쓴다", async () => {
  const signIn = getAuthOptions().callbacks!.signIn!;
  const attempt = (email: string, email_verified: boolean, provider = "google") =>
    signIn({
      user: { id: "1" } as User,
      account: { provider } as Account,
      profile: { email, email_verified } as Profile,
    });

  expect(await attempt(OWNER, true)).toBe(true);
  expect(await attempt(OWNER, false)).toBe(false);
  expect(await attempt("other@example.com", true)).toBe(false);
  expect(await attempt(OWNER, true, "other")).toBe(false);
});

test("next-auth도 다른 이메일의 세션을 풀어 주지 않는다", async () => {
  const decode = getAuthOptions().jwt!.decode!;
  const read = async (email: string) =>
    decode({ token: await sessionFor(email), secret: SECRET });
  expect(await read(OWNER)).toMatchObject({ email: OWNER });
  expect(await read("other@example.com")).toBeNull();
});

test.each([
  ["http://localhost:3001", "ttonawa.session-token", false],
  ["https://app.example", "__Secure-ttonawa.session-token", true],
])("%s의 쿠키 이름에는 모두 앱 이름이 붙는다", (url, name, secure) => {
  vi.stubEnv("NEXTAUTH_URL", url);
  expect(sessionCookieName(url)).toBe(name);
  const cookies = getAuthOptions().cookies!;
  expect(cookies).toEqual(authCookies(url));
  expect(cookies.sessionToken!.name).toBe(name);
  expect(Object.keys(cookies)).toHaveLength(6);
  for (const cookie of Object.values(cookies)) {
    expect(cookie.name).toMatch(/^(__Secure-|__Host-)?ttonawa\./);
    expect(cookie.options).toMatchObject({ httpOnly: true, sameSite: "lax", secure });
  }
});

test("로그인 오류 로그에는 오류 이름만 남긴다", () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  getAuthOptions().logger!.error!("OAUTH_CALLBACK_ERROR", new Error(`${OWNER} token`));
  expect(log.mock.calls).toEqual([["로그인 오류: OAUTH_CALLBACK_ERROR"]]);
  log.mockRestore();
});
