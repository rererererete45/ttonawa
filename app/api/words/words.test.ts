// 단어 API를 가짜 Google 서버에 연결해 처음부터 끝까지 확인한다.
import { encode } from "next-auth/jwt";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { TAB_COLUMNS, TAB_NAMES } from "@/lib/store/schema";
import { SheetsClient, type Cell } from "@/lib/store/sheets/client";
import { failure, FakeGoogle, timeout } from "@/lib/store/sheets/fake-google";
import type { NewWord, Word, WordsResponse } from "@/lib/words/rules";
import { PATCH } from "./[id]/route";
import { GET, POST } from "./route";

const ORIGIN = "http://localhost:3001";
const SECRET = "fake-secret-for-tests";
const OWNER = "owner@example.com";

const state = vi.hoisted(() => ({
  session: undefined as string | undefined,
  client: undefined as unknown,
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () =>
      state.session ? [{ name: "ttonawa.session-token", value: state.session }] : [],
  }),
}));
vi.mock("@/lib/store", async (original) => ({
  ...(await original<typeof import("@/lib/store")>()),
  getSheetsClient: () => state.client,
}));

let google: FakeGoogle;
const values = () => google.tabs.get("words")!.values;
const writes = () => google.count("append", "update", "structure");

const row = (id: string, book: string, day: number, no: number, word: string, meaning: string): Cell[] => [
  id, book, day, no, "채용", word, "명사", meaning, "", false, "2026-12-28T09:00:00.000+09:00",
];

beforeEach(async () => {
  vi.stubEnv("VERCEL", undefined);
  vi.stubEnv("AUTH_SECRET", SECRET);
  vi.stubEnv("AUTH_GOOGLE_ID", "fake-id");
  vi.stubEnv("AUTH_GOOGLE_SECRET", "fake-google-secret");
  vi.stubEnv("ALLOWED_EMAIL", OWNER);
  vi.stubEnv("NEXTAUTH_URL", ORIGIN);
  state.session = await encode({ token: { email: OWNER }, secret: SECRET });
  google = new FakeGoogle();
  for (const name of TAB_NAMES) google.addTab(name, [[...TAB_COLUMNS[name]]]);
  values().push(row("A-01-001", "A", 1, 1, "resume", "이력서"));
  state.client = new SheetsClient(google.config, google.http);
});
afterEach(() => vi.unstubAllEnvs());

const get = (etag?: string) =>
  GET(new Request(`${ORIGIN}/api/words`, { headers: etag ? { "if-none-match": etag } : {} }));

const request = (method: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`${ORIGIN}/api/words`, {
    method,
    headers: { origin: ORIGIN, "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const post = (body: unknown, headers?: Record<string, string>) => POST(request("POST", body, headers));
const patch = (id: string, body: unknown, headers?: Record<string, string>) =>
  PATCH(request("PATCH", body, headers), { params: Promise.resolve({ id }) });
const wordOf = async (response: Response) => ((await response.json()) as { word: Word }).word;

const NEW: NewWord = { word: "made up", pos: "숙어", meaning: "지어낸", topic: "", memo: "" };

describe("주인 확인", () => {
  test.each([
    ["비로그인", async () => undefined],
    ["다른 이메일", () => encode({ token: { email: "other@example.com" }, secret: SECRET })],
    ["다른 비밀값", () => encode({ token: { email: OWNER }, secret: "wrong" })],
  ])("proxy 없이 불러도 401이고 시트에 접속하지 않는다: %s", async (_name, session) => {
    state.session = await session();
    for (const response of [await get(), await post(NEW), await patch("A-01-001", { memo: "x" })]) {
      expect(response.status).toBe(401);
    }
    expect(google.requests).toHaveLength(0);
  });
});

describe("GET", () => {
  test("바뀐 것이 없으면 304, 시트에서 직접 고치면 updated_at이 같아도 200이다", async () => {
    const first = await get();
    expect(first.status).toBe(200);
    expect(first.headers.get("cache-control")).toBe("private, no-store");
    const etag = first.headers.get("etag")!;
    expect(await first.json()).toEqual({
      words: [expect.objectContaining({ word_id: "A-01-001", word: "resume", meaning: "이력서" })],
      skipped: { missing_id: 0, rows: [] },
    });

    for (const known of [etag, `W/${etag}`, `"other", ${etag}`]) {
      const same = await get(known);
      expect(same.status).toBe(304);
      expect(same.headers.get("etag")).toBe(etag);
      expect(await same.text()).toBe("");
    }

    values()[1][7] = "시트에서 고친 뜻";
    const changed = await get(etag);
    expect(changed.status).toBe(200);
    expect(changed.headers.get("etag")).not.toBe(etag);
  });

  test("시트를 정렬만 하면 바뀐 것으로 보지 않는다", async () => {
    values().push(row("A-06-017", "A", 6, 17, "resume", "재개하다"));
    const etag = (await get()).headers.get("etag")!;
    values().push(...values().splice(1, 1));
    expect((await get(etag)).status).toBe(304);
  });

  test("word_id가 빈 행과 잘못된 행은 빼고 알린다", async () => {
    values().push(["", "", "", "", "", "새 단어"], ["bad"]);
    expect(await (await get()).json()).toMatchObject({
      words: [{ word_id: "A-01-001" }],
      skipped: { missing_id: 1, rows: [{ row: 4, reason: "bad_id" }] },
    });
  });

  test("시트 오류는 내용을 드러내지 않는다", async () => {
    google.intercept("read", failure(403));
    const response = await get();
    expect(response.status).toBe(502);
    expect(await response.text()).not.toMatch(/bot@|secret/);
  });
});

describe("POST", () => {
  test("D-00-001부터 차례로 번호를 붙인다", async () => {
    const response = await post({ word: " made up ", pos: "숙어", meaning: "지어낸" });
    expect(response.status).toBe(201);
    expect(await wordOf(response)).toMatchObject({
      word_id: "D-00-001", book: "D", day: 0, no: 1, word: "made up", topic: "", memo: "", archived: false,
      updated_at: expect.stringMatching(/\+09:00$/),
    });
    expect(await wordOf(await post(NEW))).toMatchObject({ word_id: "D-00-002" });
    expect(values()).toHaveLength(4);
  });

  test("지운 단어의 번호가 기록에 남아 있으면 다시 쓰지 않는다", async () => {
    google.tabs.get("logs")!.values.push(["log", "s", "t", "D-00-007", "예전 단어"]);
    google.tabs.get("examples")!.values.push(["ex", "D-00-009"]);
    expect(await wordOf(await post(NEW))).toMatchObject({ word_id: "D-00-010" });
  });

  test("잘못된 행이 쓰는 번호도 피한다", async () => {
    values().push(["D-00-003", "D", 0, 3]);
    expect(await wordOf(await post(NEW))).toMatchObject({ word_id: "D-00-004" });
  });

  test("한 서버에 동시에 추가해도 번호가 겹치지 않는다", async () => {
    const ids = await Promise.all(
      Array.from({ length: 8 }, async () => (await wordOf(await post(NEW))).word_id),
    );
    expect(new Set(ids).size).toBe(8);
  });

  test("수식처럼 시작하는 글자를 RAW로 그대로 저장한다", async () => {
    for (const text of ["=1+1", "+82", "-ing", "@here"]) {
      const word = await wordOf(await post({ ...NEW, word: text, meaning: text, memo: text }));
      expect(word).toMatchObject({ word: text, meaning: text, memo: text });
    }
    for (const { kind, url } of google.requests) {
      if (kind === "append") expect(url.searchParams.get("valueInputOption")).toBe("RAW");
    }
  });

  test("추가한 뒤 확인에 실패하면 저장됐을 수 있다고 알린다", async () => {
    let reads = 0;
    const { fetch } = google.http;
    state.client = new SheetsClient(google.config, {
      ...google.http,
      fetch: async (url, init) => (init.method === "GET" && ++reads > 1 ? timeout() : fetch!(url, init)),
    });
    const response = await post(NEW);
    expect(response.status).toBe(504);
    expect(await response.json()).toMatchObject({ code: "write_unknown" });
    expect(values()).toHaveLength(3);
  });
});

describe("다른 서버 인스턴스와 거의 동시에 추가", () => {
  /** 모듈을 새로 불러와 줄 서기를 나누지 않는 서버를 흉내 낸다. */
  async function otherServer() {
    vi.resetModules();
    const { createWord } = await import("@/lib/store/words");
    return (word: string, now: number) =>
      createWord(new SheetsClient(google.config, google.http), { ...NEW, word }, () => now);
  }

  test("모두 같은 번호를 골라도 결국 서로 다른 번호를 갖는다", async () => {
    const servers = [await otherServer(), await otherServer(), await otherServer()];
    // 모두가 번호를 고른 뒤에야 쓰게 해서 반드시 겹치게 한다.
    const { fetch } = google.http;
    let waiting = 0;
    let open = () => {};
    const gate = new Promise<void>((resolve) => (open = resolve));
    google.http.fetch = async (url, init) => {
      if (url.includes(":append")) {
        if (++waiting === servers.length) open();
        await gate;
      }
      return fetch!(url, init);
    };
    const created = await Promise.all(servers.map((create, index) => create(`fake ${index}`, index)));

    expect(created.map(({ word_id }) => word_id).sort()).toEqual(["D-00-001", "D-00-002", "D-00-003"]);
    // 돌려준 번호와 시트의 행이 같은 단어를 가리킨다.
    for (const { word_id, word, no } of created) {
      const found = values().filter((cells) => cells[0] === word_id);
      expect(found).toHaveLength(1);
      expect([found[0][3], found[0][5]]).toEqual([no, word]);
    }
    expect(values()[1][5]).toBe("resume");
  });
});

describe("PATCH", () => {
  test("넘긴 칸과 updated_at만 바꾸고, 시트에 더한 열은 그대로 둔다", async () => {
    values()[0].push("내 열");
    values()[1].push("내 값");
    const before = [...values()[1]];
    const response = await patch("A-01-001", { meaning: "=이력서", archived: true });
    expect(response.status).toBe(200);
    const word = await wordOf(response);
    expect(word).toMatchObject({ word_id: "A-01-001", word: "resume", meaning: "=이력서", archived: true });
    const after = [...before];
    after[7] = "=이력서";
    after[9] = true;
    after[10] = word.updated_at;
    expect(values()[1]).toEqual(after);
    expect(word.updated_at).not.toBe(before[10]);
  });

  test("바뀐 것이 없으면 쓰지 않는다", async () => {
    const response = await patch("A-01-001", { meaning: "이력서" });
    expect(response.status).toBe(200);
    expect(writes()).toBe(0);
  });

  test("다시 보내는 사이 시트가 정렬돼도 맞는 행을 고친다", async () => {
    values().push(row("A-06-017", "A", 6, 17, "resume", "재개하다"));
    google.intercept("update", () => {
      values().push(...values().splice(1, 1));
      return failure(503)();
    });
    expect((await patch("A-01-001", { memo: "메모" })).status).toBe(200);
    expect(values().map((cells) => [cells[0], cells[8]]).slice(1)).toEqual([
      ["A-06-017", ""],
      ["A-01-001", "메모"],
    ]);
  });

  test.each(["D-00-404", "bad", "A-1-1"])("없는 단어 %s는 404", async (id) => {
    expect((await patch(id, { memo: "x" })).status).toBe(404);
    expect(writes()).toBe(0);
  });

  test("겹치거나 잘못된 행은 고치지 않는다", async () => {
    values().push(row("A-01-001", "A", 1, 1, "resume", "겹침"));
    expect((await patch("A-01-001", { memo: "x" })).status).toBe(409);
    expect(writes()).toBe(0);
  });

  test("주제는 내 단어장에서만 고친다", async () => {
    expect((await patch("A-01-001", { topic: "다른 주제" })).status).toBe(400);
    await post(NEW);
    expect(await wordOf(await patch("D-00-001", { topic: "회의" }))).toMatchObject({ topic: "회의" });
  });
});

describe("잘못된 입력은 시트에 쓰지 않는다", () => {
  test.each<[string, unknown, string]>([
    ["단어 없음", { pos: "명사", meaning: "뜻" }, "word"],
    ["빈 뜻", { ...NEW, meaning: "  " }, "meaning"],
    ["품사가 숫자", { ...NEW, pos: 1 }, "pos"],
    ["너무 긴 단어", { ...NEW, word: "a".repeat(201) }, "word"],
    ["단어에 줄바꿈", { ...NEW, word: "a\nb" }, "word"],
    ["키를 직접 정함", { ...NEW, word_id: "A-01-001" }, "_"],
    ["보관 상태를 정함", { ...NEW, archived: true }, "_"],
  ])("POST: %s", async (_name, body, field) => {
    const response = await post(body);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      code: "invalid_input",
      fields: { [field]: expect.any(String) },
    });
    expect(google.requests).toHaveLength(0);
  });

  test.each<[string, unknown]>([
    ["빈 요청", {}],
    ["키", { word_id: "D-00-001" }],
    ["책", { book: "D" }],
    ["시각", { updated_at: "2026" }],
    ["archived가 글자", { archived: "TRUE" }],
    ["빈 단어", { word: "" }],
  ])("PATCH: %s", async (_name, body) => {
    expect((await patch("A-01-001", body)).status).toBe(400);
    expect(google.requests).toHaveLength(0);
  });

  test.each<[string, unknown, Record<string, string>, number]>([
    ["다른 사이트", NEW, { origin: "https://evil.example" }, 403],
    ["JSON이 아닌 형식", NEW, { "content-type": "text/plain" }, 415],
    ["깨진 JSON", "{", {}, 400],
    ["배열", [NEW], {}, 400],
    ["너무 큰 요청", { ...NEW, memo: "가".repeat(20_000) }, {}, 413],
  ])("%s", async (_name, body, headers, status) => {
    expect((await post(body, headers)).status).toBe(status);
    expect((await patch("A-01-001", body, headers)).status).toBe(status);
    expect(google.requests).toHaveLength(0);
  });

  test("Origin이 없어도 거절한다", async () => {
    const bare = new Request(`${ORIGIN}/api/words`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(NEW),
    });
    expect((await POST(bare)).status).toBe(403);
  });
});

describe("시트에 더한 교재", () => {
  const bodyOf = async () => (await (await get()).json()) as WordsResponse;

  test("`words_이름` 탭을 만들면 그 이름의 책이 생기고, 머리글의 순서와 말은 자유롭다", async () => {
    google.addTab("words_가짜 교재", ([
      ["단어", "뜻", "day", "번호", "메모"],
      ["zorp", "조르프", 31, 1, ""], ["blim", "블림", 1, 2, "메모"], ["", "", "", "", ""],
      ["blam", "", 1, 3, ""], ["blom", "블롬", 1, 2, ""], ["blum", "블룸", "하루", 1, ""],
    ]));
    const { words, skipped } = await bodyOf();
    expect(words.map(({ word_id, book, word, memo }) => [word_id, book, word, memo])).toEqual([
      ["A-01-001", "A", "resume", ""], ["가짜_교재-01-002", "가짜_교재", "blim", "메모"], ["가짜_교재-31-001", "가짜_교재", "zorp", ""],
    ]);
    expect(skipped.rows.map(({ tab, row: at, problem }) => [tab, at, problem])).toEqual([
      ["words_가짜 교재", 5, "비었거나 읽을 수 없는 칸이 있어요: meaning"],
      ["words_가짜 교재", 6, "day와 no가 3행과 같아요"],
      ["words_가짜 교재", 7, "비었거나 읽을 수 없는 칸이 있어요: day"],
    ]);
  });

  test("쓸 수 없는 이름의 탭은 까닭을 알린다", async () => {
    google.addTab("words_950", [["day", "no", "word", "meaning"], [1, 1, "zorp", "조르프"]]);
    google.addTab("words_가짜 책", [["day", "no", "word", "meaning"]]);
    google.addTab("words_가짜_책", [["day", "no", "word", "meaning"]]);
    const { words, skipped } = await bodyOf();
    expect(words).toHaveLength(1);
    expect(skipped.rows.map(({ tab, problem }) => [tab, problem])).toEqual([
      ["words_950", "탭 이름을 바꿔 주세요. words_ 뒤에 두 글자부터 스무 글자까지, 숫자만 쓰지 말고 적어야 해요"],
      ["words_가짜_책", "words_가짜 책 탭과 이름이 같아요"],
    ]);
  });

  test("머리글이 모자란 탭만 빠지고 나머지 단어는 나온다", async () => {
    google.addTab("words_가짜", ([["단어", "뜻"], ["zorp", "조르프"]]));
    const { words, skipped } = await bodyOf();
    expect(words).toHaveLength(1);
    expect(skipped.rows).toMatchObject([{ tab: "words_가짜", row: 1, problem: "첫 행에 day, no 머리글이 없어요" }]);
  });

  test("더한 교재의 단어도 고치고, 없는 열에 쓸 때는 이유를 알린다", async () => {
    google.addTab("words_가짜", ([["day", "no", "word", "meaning", "pos", "memo"], [1, 1, "zorp", "조르프", "명사", ""]]));
    const id = encodeURIComponent("가짜-01-001");
    expect(await wordOf(await patch(id, { memo: "새 메모" }))).toMatchObject({ word_id: "가짜-01-001", memo: "새 메모" });
    expect(google.tabs.get("words_가짜")!.values[1]).toEqual([1, 1, "zorp", "조르프", "명사", "새 메모"]);
    const refused = await patch(id, { archived: true });
    expect(refused.status).toBeGreaterThanOrEqual(400);
    expect(await refused.json()).toMatchObject({ error: expect.stringContaining("archived 머리글") });
    expect((await patch(encodeURIComponent("없는책-01-001"), { memo: "x" })).status).toBe(404);
  });
});
