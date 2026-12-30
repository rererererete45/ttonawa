import { existsSync, globSync, readFileSync } from "node:fs";
import { request } from "node:http";
import { parseEnv } from "node:util";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { PUBLIC_FILES } from "@/lib/auth/public-files";
import { readSource } from "@/lib/words/source";
import { createLeakFinder } from "./leaks";
import { startServer, type Server } from "./server";

let server: Server;
beforeAll(async () => {
  server = await startServer();
});
afterAll(() => server?.stop());

interface Answer {
  status: number;
  location: string;
  type: string;
  body: Buffer;
}

/** fetch는 `..`을 먼저 정리해 버려서, 적은 그대로 보낸다. 로그인 쿠키는 없다. */
function get(path: string, method = "GET"): Promise<Answer> {
  const { hostname, port } = new URL(server.url);
  return new Promise((resolve, reject) => {
    request({ hostname, port, path, method }, (response) => {
      const chunks: Buffer[] = [];
      response.on("data", (chunk: Buffer) => chunks.push(chunk));
      response.on("end", () =>
        resolve({
          status: response.statusCode!,
          location: response.headers.location ?? "",
          type: response.headers["content-type"] ?? "",
          body: Buffer.concat(chunks),
        }),
      );
    }).on("error", reject).end();
  });
}

describe("모든 답에 붙는 보안 머리글", () => {
  test.each(["/signin", "/words", "/api/words", "/icons/icon-192.png", "/serwist/sw.js"])("%s", async (path) => {
    const { headers } = await fetch(server.url + path, { redirect: "manual" });
    const policy = headers.get("content-security-policy")!;
    // 다른 곳의 코드를 부르지도, 다른 사이트의 틀 안에 들어가지도 않는다.
    expect(policy).toContain("default-src 'self'");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).not.toMatch(/https?:|\*|unsafe-eval/);
    expect([headers.get("x-content-type-options"), headers.get("x-frame-options"), headers.get("referrer-policy")])
      .toEqual(["nosniff", "DENY", "same-origin"]);
    expect(headers.get("permissions-policy")).toContain("microphone=()");
    expect(headers.get("x-powered-by")).toBeNull();
  });
});

async function expectSignIn(path: string) {
  const { status, location } = await get(path);
  expect([path, status, location.split("?")[0]]).toEqual([path, 307, "/signin"]);
}

describe("로그인하지 않아도 열리는 파일", () => {
  test("목록이 적어 둔 것과 같고 모두 열린다", async () => {
    expect(PUBLIC_FILES).toEqual([
      "/manifest.webmanifest",
      "/icons/icon-192.png",
      "/icons/icon-512.png",
      "/icons/maskable-512.png",
      "/screens/today.png",
      "/screens/quiz.png",
      "/screens/stats.png",
      "/screens/today-wide.png",
      "/serwist/sw.js",
    ]);
    for (const path of PUBLIC_FILES) {
      const { status, type } = await get(path);
      expect([path, status]).toEqual([path, 200]);
      expect(type).toMatch(/^(image\/png|application\/(manifest\+json|javascript))/);
    }
  });

  test("설치한 앱이 같은 앱으로 이어지고, 앱 정보에 적힌 그림이 모두 열린다", async () => {
    const manifest = JSON.parse((await get("/manifest.webmanifest")).body.toString());
    // 이 셋이 바뀌면 설치한 앱과 다른 앱이 된다.
    expect(manifest).toMatchObject({ id: "/", start_url: "/", scope: "/", name: "슬쩍", short_name: "슬쩍" });
    const pictures = [manifest.icons, manifest.screenshots, ...manifest.shortcuts.map(({ icons }: { icons: unknown }) => icons)]
      .flat() as { src: string; sizes: string }[];
    for (const { src, sizes } of pictures) {
      const { status, body } = await get(src);
      // PNG의 머리글에 적힌 너비와 높이
      expect([src, status, `${body.readUInt32BE(16)}x${body.readUInt32BE(20)}`]).toEqual([src, 200, sizes]);
    }
  });

  test("비슷한 경로는 막힌다", async () => {
    for (const path of PUBLIC_FILES) {
      const [, folder, name] = /^(.*\/)([^/]+)$/.exec(path)!;
      for (const similar of [
        `${path}/x`,
        `${path}.map`,
        `${path}%20`,
        `${path}%00`,
        `${path};x`,
        path.toUpperCase(),
        folder + name[0].toUpperCase() + name.slice(1),
        path.replace(".", "%2E"),
        `${folder}%${name.charCodeAt(0).toString(16)}${name.slice(1)}`,
        `${folder}x-${name}`,
        `/x${path}`,
        `/public${path}`,
        `${path}/../../words`,
        `${path}/%2e%2e/%2e%2e/words`,
        `${folder}..%2Fwords`,
      ]) {
        await expectSignIn(similar);
      }
      // 끝의 /와 겹친 /는 Next가 정리한 주소로 보내기만 하고 내용은 주지 않는다.
      for (const untidy of [`${path}/`, `/${path}`]) {
        const { status, location } = await get(untidy);
        expect([untidy, status, location]).toEqual([untidy, 308, path]);
      }
    }
    for (const folder of ["/icons", "/serwist", "/icon.svg", "/manifest.json", "/sw.js"]) await expectSignIn(folder);
  });

  test("이미 열려 있는 경로를 거쳐 다른 화면으로 갈 수 없다", async () => {
    for (const path of ["/_next/static/../../words", "/_next/static/%2e%2e/%2e%2e/words", "/api/auth/../../words"]) {
      await expectSignIn(path);
    }
    expect((await get("/_next/static/..%2f..%2fwords")).status).toBe(404);
    expect((await get("/api/auth/../words")).status).toBe(401);
  });

  test("정해 두지 않은 새 경로는 막힌다", async () => {
    const name = crypto.randomUUID();
    for (const path of [`/${name}`, `/${name}/x`, `/${name}.js`, `/${name}.png`, `/icons/${name}.png`, `/serwist/${name}.js`]) {
      await expectSignIn(path);
    }
    for (const method of ["GET", "POST"]) expect((await get(`/api/${name}`, method)).status).toBe(401);
  });
});

/** app 폴더의 파일이 열리는 주소. `[id]`는 아무 값이나 넣는다. */
function routeOf(file: string): string {
  const route = `/${file.replaceAll("\\", "/")}`
    .replace(/^\/app/, "")
    .replace(/\/(page|route)\.tsx?$/, "")
    .replace(/\/\([^/]+\)/g, "")
    .replace(/\[+(?:\.\.\.)?[^\]]+\]+/g, "x");
  return route === "/manifest.ts" ? "/manifest.webmanifest" : route || "/";
}

test("app과 public 폴더의 모든 화면, API, 파일은 목록에 없으면 막힌다", async () => {
  const files = [
    ...globSync("app/**/{page,route}.{ts,tsx}"),
    ...globSync("app/**/{manifest,robots,sitemap,icon*,apple-icon*,favicon*,opengraph-image*,twitter-image*}.*"),
  ].map(routeOf);
  const assets = globSync("public/**/*.*").map((file) => file.replaceAll("\\", "/").replace(/^public/, ""));
  // 찾는 방법이 틀려 아무것도 보지 않고 지나가지 않게 한다.
  expect(files).toEqual(expect.arrayContaining(["/", "/quiz", "/quiz/practice", "/listen", "/listen/x", "/words/x", "/stats", "/settings", "/api/words", "/api/logs", "/api/states", "/api/settings", "/api/questions", "/api/listening", "/api/listening/audio/x", "/ja", "/ja/quiz", "/ja/words/x", "/ja/stats", "/ja/settings", "/api/japanese", "/manifest.webmanifest", "/icon.svg"]));
  expect(assets).toHaveLength(7);

  const opened: string[] = [];
  for (const path of [...files, ...assets]) {
    const { status, location } = await get(path);
    const blocked = path.startsWith("/api/") ? status === 401 : status === 307 && location.startsWith("/signin?");
    if (!blocked) opened.push(path);
  }
  expect(opened.sort()).toEqual(
    // `/serwist/x`는 막히고 `/serwist/sw.js`만 위의 목록에서 열린다.
    ["/api/auth/x", "/signin", ...PUBLIC_FILES.filter((path) => path !== "/serwist/sw.js")].sort(),
  );
});

describe("열린 파일의 내용", () => {
  const SOURCE = "data/2026_업무현황_시트.html";
  const words = existsSync(SOURCE) ? readSource(readFileSync(SOURCE, "utf8")) : [];
  const email = existsSync(".env.local")
    ? (parseEnv(readFileSync(".env.local", "utf8")).ALLOWED_EMAIL ?? "").trim()
    : "";

  /** 서비스 워커에 적힌 미리 저장할 파일 */
  async function precached(): Promise<string[]> {
    const text = (await get("/serwist/sw.js")).body.toString();
    return [...text.matchAll(/["']?url["']?:\s*["'`]([^"'`]+)["'`]/g)]
      .map(([, url]) => url)
      .filter((url) => url.startsWith("/"));
  }
  const built = () =>
    globSync(".next/static/**/*.*").map((file) => file.replaceAll("\\", "/").replace(/^\.next/, "/_next"));

  test("미리 저장할 파일은 빌드된 /_next/static/의 파일과 똑같다", async () => {
    const listed = await precached();
    expect(listed.length).toBeGreaterThan(50);
    expect(listed.sort()).toEqual(built().sort());
    expect(listed.filter((path) => path.endsWith(".map"))).toEqual([]);
  });

  test("서비스 워커와 화면에 적힌 앱의 버전이 같다", async () => {
    const [version] = /[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/.exec((await get("/serwist/sw.js")).body.toString())!;
    const scripts = built().filter((path) => path.endsWith(".js"));
    const found = await Promise.all(scripts.map(async (path) => (await get(path)).body.includes(version)));
    expect(found).toContain(true);
  });

  async function leaksIn(secrets: Parameters<typeof createLeakFinder>[0]) {
    const find = createLeakFinder(secrets);
    const leaks: string[] = [];
    for (const path of new Set([...PUBLIC_FILES, "/signin", ...(await precached()), ...built()])) {
      const { status, type, body } = await get(path);
      expect([path, status]).toEqual([path, 200]);
      const isText = !/^(image\/png|font\/)/.test(type);
      for (const kind of find(body, isText)) leaks.push(`${path}: ${kind}`);
    }
    return leaks;
  }

  test("이메일 주소, 단어 번호, 답안 기록이 없다", async () => {
    expect(await leaksIn({ words: [], exact: [] })).toEqual([]);
  });

  test.skipIf(words.length === 0)(
    `단어 원본의 단어와 뜻이 없다${words.length === 0 ? " (건너뜀: data/에 단어 원본이 없다)" : ""}`,
    async () => {
      expect(await leaksIn({ words, exact: [] })).toEqual([]);
    },
  );

  test.skipIf(!email)(
    `허용 이메일이 없다${email ? "" : " (건너뜀: .env.local에 ALLOWED_EMAIL이 없다)"}`,
    async () => {
      expect(await leaksIn({ words: [], exact: [email] })).toEqual([]);
    },
  );
});
