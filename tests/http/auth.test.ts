import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { createServer, type AddressInfo } from "node:net";
import { encode } from "next-auth/jwt";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

const SECRET = "fake-secret-for-http-tests";
const OWNER = "owner@example.com";
const COOKIE = "ttonawa.session-token";
/** lib/auth/account.ts가 만드는 계정 표시 */
const ACCOUNT = createHash("sha256").update(`ttonawa:${OWNER}`).digest("base64url").slice(0, 22);

// 프로세스 환경변수가 .env.local보다 우선하므로 실제 키는 쓰이지 않는다.
const FAKE_ENV = {
  AUTH_SECRET: SECRET,
  AUTH_GOOGLE_ID: "fake-google-id",
  AUTH_GOOGLE_SECRET: "fake-google-secret",
  ALLOWED_EMAIL: OWNER,
  GOOGLE_SERVICE_ACCOUNT_EMAIL: "",
  GOOGLE_PRIVATE_KEY: "",
  SHEET_ID: "",
  TEST_SHEET_ID: "",
};

interface Server {
  url: string;
  stop: () => Promise<void>;
}

/** 3001을 쓰는 개발 서버와 부딪치지 않게 빈 포트를 고른다. */
async function freePort(): Promise<number> {
  const probe = createServer().listen(0, "localhost");
  await once(probe, "listening");
  const { port } = probe.address() as AddressInfo;
  probe.close();
  await once(probe, "close");
  return port;
}

async function stopProcess(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  child.kill("SIGTERM");
  await once(child, "exit");
}

async function startServer(env: Record<string, string> = {}): Promise<Server> {
  const port = await freePort();
  const url = `http://localhost:${port}`;
  const child = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "-H", "localhost", "-p", `${port}`],
    {
      stdio: "ignore",
      env: {
        ...process.env,
        NODE_ENV: "production",
        NEXT_TELEMETRY_DISABLED: "1",
        NEXTAUTH_URL: url,
        ...FAKE_ENV,
        ...env,
      },
    },
  );

  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) break;
    try {
      await fetch(`${url}/signin`);
      return { url, stop: () => stopProcess(child) };
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  await stopProcess(child);
  throw new Error("서버가 뜨지 않았다. 먼저 npm run build를 실행한다.");
}

const sessionFor = (email: string, secret = SECRET) =>
  encode({ token: { email }, secret });

const cookie = (session: string, name = COOKIE) => ({ cookie: `${name}=${session}` });

/** 암호문 가운데 글자 하나를 바꾼다. */
function tamper(session: string): string {
  const parts = session.split(".");
  parts[3] = (parts[3][0] === "A" ? "B" : "A") + parts[3].slice(1);
  return parts.join(".");
}

async function expectDenied(server: Server, headers: Record<string, string> = {}) {
  // 아직 만들지 않은 경로도 넣어, 새 경로가 기본으로 막히는지 본다.
  for (const path of ["/", "/quiz", "/words", "/words/new", "/words/A-01-001?x=1", "/robots.txt", "/_next/image"]) {
    const page = await fetch(server.url + path, { redirect: "manual", headers });
    expect(page.status, path).toBe(307);
    expect(new URL(page.headers.get("location")!, server.url).href).toBe(
      `${server.url}/signin?callbackUrl=${encodeURIComponent(path)}`,
    );
  }
  for (const path of ["/api", "/api/words", "/api/words/D-00-001", "/api/logs?after=1", "/api/cron/examples", "/api/authx"]) {
    for (const method of ["GET", "POST", "PATCH", "PUT", "DELETE"]) {
      const api = await fetch(server.url + path, { method, redirect: "manual", headers });
      expect(api.status, `${method} ${path}`).toBe(401);
      expect(api.headers.get("cache-control")).toBe("private, no-store");
      expect(await api.json()).toEqual({ error: expect.any(String) });
    }
  }
}

describe("설정이 모두 있을 때", () => {
  let server: Server;
  beforeAll(async () => {
    server = await startServer();
  });
  afterAll(() => server?.stop());

  test("허용 이메일의 세션만 들어온다", async () => {
    const headers = cookie(await sessionFor(OWNER));
    const page = await fetch(server.url, { redirect: "manual", headers });
    expect(page.status).toBe(200);
    expect(page.headers.get("cache-control")).toContain("no-store");
    expect(await page.text()).toContain("로그아웃");
    // 시트 설정을 비워 두었으므로 문을 통과한 요청은 시트 앞에서 503으로 끝난다.
    const api = await fetch(`${server.url}/api/words`, { headers });
    expect(api.status).toBe(503);
    expect(await api.json()).toMatchObject({ code: "not_initialized" });
  });

  test.each([
    ["/quiz", "시험"],
    ["/words", "단어장"],
    ["/words/new", "단어 추가"],
    ["/words/A-01-001", "단어"],
  ])("%s 화면이 열리고, 단어는 화면이 아니라 API로만 온다", async (path, title) => {
    const page = await fetch(server.url + path, { headers: cookie(await sessionFor(OWNER)) });
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain(`<title>${title} | 또나와</title>`);
    expect(html).toContain("단어를 불러오는 중이에요");
  });

  test("쿠키가 없으면 막는다", () => expectDenied(server));

  test("다른 이메일의 세션을 막는다", async () =>
    expectDenied(server, cookie(await sessionFor("other@example.com"))));

  test("변조된 세션을 막는다", async () =>
    expectDenied(server, cookie(tamper(await sessionFor(OWNER)))));

  test("다른 비밀값으로 만든 세션을 막는다", async () =>
    expectDenied(server, cookie(await sessionFor(OWNER, "wrong-secret"))));

  test("기본 쿠키 이름, Authorization 헤더, 내부용 헤더로는 열리지 않는다", async () => {
    const session = await sessionFor(OWNER);
    await expectDenied(server, cookie(session, "next-auth.session-token"));
    await expectDenied(server, { authorization: `Bearer ${session}` });
    await expectDenied(server, {
      "x-middleware-subrequest": "proxy:proxy:proxy:proxy:proxy",
      "x-forwarded-host": "evil.example",
    });
  });

  test("로그인 화면은 열리고 정적 파일을 받을 수 있다", async () => {
    const page = await fetch(`${server.url}/signin`);
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain("Google로 로그인");
    const [, asset] = /(\/_next\/static\/[^"\\]+)/.exec(html)!;
    expect((await fetch(server.url + asset)).status).toBe(200);
  });

  test("로그인을 시작하면 이 앱의 쿠키만 만들고 Google로 보낸다", async () => {
    const csrf = await fetch(`${server.url}/api/auth/csrf`);
    const { csrfToken } = (await csrf.json()) as { csrfToken: string };
    const jar = csrf.headers.getSetCookie().map((each) => each.split(";")[0]);
    const start = await fetch(`${server.url}/api/auth/signin/google`, {
      method: "POST",
      redirect: "manual",
      headers: { cookie: jar.join("; ") },
      body: new URLSearchParams({ csrfToken, callbackUrl: "https://evil.example/" }),
    });
    const target = new URL(start.headers.get("location")!);
    expect(target.origin).toBe("https://accounts.google.com");
    expect(target.searchParams.get("redirect_uri")).toBe(
      `${server.url}/api/auth/callback/google`,
    );
    const names = [...csrf.headers.getSetCookie(), ...start.headers.getSetCookie()];
    expect(names.length).toBeGreaterThan(2);
    for (const each of names) expect(each).toMatch(/^ttonawa\./);
    // 다른 사이트로 돌려보내지 않는다.
    expect(names.join()).not.toContain("evil.example");
  });
});

test("ALLOWED_EMAIL이 비어 있으면 모두 막고 로그인도 시작하지 않는다", async () => {
  const server = await startServer({ ALLOWED_EMAIL: "" });
  try {
    await expectDenied(server, cookie(await sessionFor(OWNER)));
    await expectDenied(server, cookie(await sessionFor("")));
    expect((await fetch(`${server.url}/api/auth/providers`)).status).toBe(503);
    const html = await (await fetch(`${server.url}/signin`)).text();
    expect(html).toContain("ALLOWED_EMAIL");
    expect(html).not.toContain("Google로 로그인");
  } finally {
    await server.stop();
  }
});

describe("Vercel 운영 환경을 흉내 낼 때", () => {
  const PRODUCTION = {
    VERCEL: "1",
    VERCEL_ENV: "production",
    NEXTAUTH_URL: "https://ttonawa.example",
    GOOGLE_SERVICE_ACCOUNT_EMAIL: "bot@example.com",
    // 형식이 틀린 키라서 Google에 접속하기 전에 멈춘다.
    GOOGLE_PRIVATE_KEY: "fake-key",
  };
  const SECURE_COOKIE = `__Secure-${COOKIE}`;

  test("https 쿠키로만 들어오고, 비로그인은 막는다", async () => {
    const server = await startServer(PRODUCTION);
    try {
      await expectDenied(server);
      const session = await sessionFor(OWNER);
      // 맥에서 쓰는 이름의 쿠키는 받지 않는다.
      await expectDenied(server, cookie(session));
      await expectDenied(server, cookie(await sessionFor("other@example.com"), SECURE_COOKIE));
      const page = await fetch(server.url, { redirect: "manual", headers: cookie(session, SECURE_COOKIE) });
      expect(page.status).toBe(200);

      const csrf = await fetch(`${server.url}/api/auth/csrf`);
      const { csrfToken } = (await csrf.json()) as { csrfToken: string };
      const start = await fetch(`${server.url}/api/auth/signin/google`, {
        method: "POST",
        redirect: "manual",
        headers: { cookie: csrf.headers.getSetCookie().map((each) => each.split(";")[0]).join("; ") },
        body: new URLSearchParams({ csrfToken, callbackUrl: "/" }),
      });
      expect(new URL(start.headers.get("location")!).searchParams.get("redirect_uri")).toBe(
        "https://ttonawa.example/api/auth/callback/google",
      );
      const made = [...csrf.headers.getSetCookie(), ...start.headers.getSetCookie()];
      expect(made.length).toBeGreaterThan(2);
      for (const each of made) {
        expect(each).toMatch(/^__(Secure|Host)-ttonawa\./);
        expect(each).toMatch(/; Secure/);
        expect(each).toMatch(/; HttpOnly/);
      }
    } finally {
      await server.stop();
    }
  });

  test.each([
    ["운영은 SHEET_ID만 찾는다", "production", { TEST_SHEET_ID: "fake-test" }, 503, "환경변수가 비어 있습니다: SHEET_ID"],
    ["운영에서 SHEET_ID가 있으면 시트 인증까지 간다", "production", { SHEET_ID: "fake-real" }, 502, "GOOGLE_PRIVATE_KEY 형식이 올바르지 않습니다."],
    ["미리보기는 실제용 시트를 쓰지 않는다", "preview", { SHEET_ID: "fake-real" }, 503, "환경변수가 비어 있습니다: TEST_SHEET_ID"],
  ])("%s", async (_name, place, sheet, status, error) => {
    const server = await startServer({ ...PRODUCTION, VERCEL_ENV: place, ...sheet });
    try {
      const headers = cookie(await sessionFor(OWNER), SECURE_COOKIE);
      for (const path of ["/api/words", `/api/logs?account=${ACCOUNT}`]) {
        const response = await fetch(server.url + path, { headers });
        expect([response.status, await response.json()]).toEqual([
          status,
          { error, code: status === 502 ? "access_denied" : "not_initialized" },
        ]);
      }
    } finally {
      await server.stop();
    }
  });

  test("환경변수가 하나도 없거나 localhost 주소를 옮겨 왔으면 모두 막는다", async () => {
    const empty = Object.fromEntries(Object.keys({ ...FAKE_ENV, ...PRODUCTION }).map((name) => [name, ""]));
    for (const env of [
      { ...empty, VERCEL: "1", VERCEL_ENV: "production" },
      { ...PRODUCTION, NEXTAUTH_URL: "http://localhost:3001" },
    ]) {
      const server = await startServer(env);
      try {
        for (const name of [COOKIE, SECURE_COOKIE]) {
          await expectDenied(server, cookie(await sessionFor(OWNER), name));
        }
        expect(await (await fetch(`${server.url}/signin`)).text()).toContain("NEXTAUTH_URL");
      } finally {
        await server.stop();
      }
    }
  });
});
