// 기록 API를 가짜 Google 서버에 연결해 처음부터 끝까지 확인한다.
import { encode } from "next-auth/jwt";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { accountOf } from "@/lib/auth/account";
import { sampleLog } from "@/lib/logs/fixture";
import type { LogEntry, LogPage, PushResult } from "@/lib/logs/rules";
import { PAGE_ROWS } from "@/lib/store/logs";
import { TAB_COLUMNS, TAB_NAMES } from "@/lib/store/schema";
import { SheetsClient, type Cell } from "@/lib/store/sheets/client";
import { failure, FakeGoogle, timeout } from "@/lib/store/sheets/fake-google";
import { GET, POST } from "./route";

const ORIGIN = "http://localhost:3001";
const SECRET = "fake-secret-for-tests";
const OWNER = "owner@example.com";
const ACCOUNT = accountOf({ email: OWNER });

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
const values = () => google.tabs.get("logs")!.values;
const rowOf = (entry: LogEntry): Cell[] => TAB_COLUMNS.logs.map((name) => entry[name] ?? "");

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
  state.client = new SheetsClient(google.config, google.http);
});
afterEach(() => vi.unstubAllEnvs());

const get = (query: Record<string, string> = {}) =>
  GET(new Request(`${ORIGIN}/api/logs?${new URLSearchParams({ account: ACCOUNT, ...query })}`));
const page = async (query?: Record<string, string>) => (await (await get(query)).json()) as LogPage;
const post = (entries: unknown, { account = ACCOUNT, origin = ORIGIN } = {}) =>
  POST(
    new Request(`${ORIGIN}/api/logs`, {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ account, entries }),
    }),
  );
const push = async (entries: unknown) => (await (await post(entries)).json()) as PushResult;

describe("주인 확인", () => {
  test("로그인하지 않았거나 다른 계정이면 시트에 접속하지 않는다", async () => {
    for (const response of [
      await get({ account: "other" }),
      await post([sampleLog()], { account: "other" }),
    ]) {
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ code: "other_account" });
    }
    expect((await post([sampleLog()], { origin: "https://evil.example" })).status).toBe(403);
    state.session = await encode({ token: { email: "other@example.com" }, secret: SECRET });
    expect([(await get()).status, (await post([sampleLog()])).status]).toEqual([401, 401]);
    expect(google.requests).toHaveLength(0);
  });

  test("계정 표시에서 이메일을 알아볼 수 없고, 대소문자가 달라도 같다", () => {
    expect(ACCOUNT).toMatch(/^[\w-]{22}$/);
    expect(accountOf({ email: " Owner@Example.com " })).toBe(ACCOUNT);
    expect(accountOf({ email: "other@example.com" })).not.toBe(ACCOUNT);
  });
});

describe("POST", () => {
  test("명세서의 열 순서대로 맨 아래에 추가하고, 다시 추가 시도의 등급은 비운다", async () => {
    const first = sampleLog({ user_answer: "=1+1", correct: false });
    const again = sampleLog({ attempt: 2 });
    expect(await push([first, again])).toEqual({ saved: [first.log_id, again.log_id], rejected: [] });
    expect(values().slice(1)).toEqual([rowOf(first), rowOf(again)]);
    expect(values()[1][9]).toBe("=1+1");
    expect(values()[2][11]).toBe("");
    const { url } = google.requests.find(({ kind }) => kind === "append")!;
    expect(url.searchParams.get("valueInputOption")).toBe("RAW");
    expect(google.count("update", "structure")).toBe(0);
  });

  test("이미 있는 log_id와 한 요청에 겹친 log_id는 빼고 넣는다", async () => {
    const [a, b] = [sampleLog(), sampleLog()];
    await push([a]);
    expect((await push([a, b, b])).saved).toEqual([a.log_id, b.log_id]);
    expect(values().slice(1).map(([id]) => id)).toEqual([a.log_id, b.log_id]);
    const appends = google.count("append");
    expect((await push([a, b])).saved).toHaveLength(2);
    expect(google.count("append")).toBe(appends);
  });

  test("같은 묶음이 동시에 두 번 와도 한 번만 넣는다", async () => {
    const entries = [sampleLog(), sampleLog()];
    await Promise.all([post(entries), post(entries), post(entries)]);
    expect(values()).toHaveLength(3);
  });

  test("시트에 더한 교재의 단어와 문제도 기록한다", async () => {
    const word = { ...sampleLog(), word_id: "가짜_보카-31-001" };
    const question = { ...sampleLog(), word_id: "가짜_실전-01-131", q_type: "part7" as const, grade: null };
    const result = await push([word, question]);
    expect(result).toMatchObject({ saved: [word.log_id, question.log_id], rejected: [] });
  });

  test.each<[string, object | null]>([
    ["객체가 아님", null],
    ["UUID가 아님", { log_id: "=1" }],
    ["session_id가 없음", { session_id: undefined }],
    ["한국 시간이 아님", { answered_at: "2026-12-28T00:00:00.000Z" }],
    ["없는 날짜", { answered_at: "2026-13-41T00:00:00.000+09:00" }],
    ["번호가 아님", { word_id: "1" }],
    ["빈 단어", { word: "" }],
    ["모르는 유형", { q_type: "blank" }],
    ["모르는 범위", { scope: "words" }],
    ["0번째 시도", { attempt: 0 }],
    ["정답이 글자", { correct: "true" }],
    ["너무 긴 답", { user_answer: "가".repeat(501) }],
    ["답에 줄바꿈", { user_answer: "a\nb" }],
    ["음수 시간", { response_ms: -1 }],
    ["정답인데 1등급", { grade: 1 }],
    ["다시 푼 답의 등급", { attempt: 2, grade: 3 }],
    ["모르는 기기", { device: "ios" }],
    ["예문 번호", { example_id: "x" }],
  ])("잘못된 기록만 거절하고 나머지는 넣는다: %s", async (_name, changes) => {
    const good = sampleLog();
    const bad = changes && { ...sampleLog(), ...changes };
    const result = await push([bad, good]);
    expect(result.saved).toEqual([good.log_id]);
    expect(result.rejected).toEqual(bad ? [bad.log_id] : []);
    expect(values()).toHaveLength(2);
  });

  test("묶음이 비었거나 너무 많거나 너무 크면 거절한다", async () => {
    for (const entries of [undefined, [], Array.from({ length: 101 }, () => sampleLog())]) {
      expect((await post(entries)).status).toBe(400);
    }
    const big = Array.from({ length: 60 }, () => sampleLog({ user_answer: "가".repeat(500) }));
    expect((await post(big)).status).toBe(413);
    expect(google.count("append")).toBe(0);
  });

  test("429는 저장되지 않은 것으로, 응답이 끊기면 모르는 것으로 알리고 다시 넣지 않는다", async () => {
    google.intercept("append", ...Array.from({ length: 5 }, () => failure(429)));
    const refused = await post([sampleLog()]);
    expect([refused.status, (await refused.json()).code]).toEqual([503, "unavailable"]);
    for (const broken of [timeout, failure(500), failure(503)]) {
      const before = google.count("append");
      google.intercept("append", broken);
      const lost = await post([sampleLog()]);
      expect([lost.status, (await lost.json()).code]).toEqual([504, "write_unknown"]);
      expect(google.count("append")).toBe(before + 1);
    }
    expect(values()).toHaveLength(1);
  });

  test("머리글이 바뀌었으면 읽지도 쓰지도 않는다", async () => {
    values()[0].reverse();
    expect([(await post([sampleLog()])).status, (await get()).status]).toEqual([503, 503]);
    expect(google.count("append")).toBe(0);
  });
});

describe("GET", () => {
  const seed = (count: number) => {
    const entries = Array.from({ length: count }, () => sampleLog());
    values().push(...entries.map(rowOf));
    return entries;
  };

  test("넣은 기록을 그대로 돌려주고, 다음에는 새 행만 준다", async () => {
    const entries = [sampleLog({ correct: false }), sampleLog({ attempt: 2 })];
    await push(entries);
    const first = await page();
    expect(first).toEqual({
      entries, skipped: 0, reset: false, row: 3, last: entries[1].log_id, more: false,
    });
    const next = { after: "3", last: first.last };
    expect(await page(next)).toEqual({ ...first, entries: [] });
    const [added] = seed(1);
    expect(await page(next)).toMatchObject({ entries: [added], reset: false, row: 4 });
  });

  test("비어 있으면 머리글 자리에서 다시 시작한다", async () => {
    const empty = await page();
    expect(empty).toEqual({ entries: [], skipped: 0, reset: false, row: 1, last: "log_id", more: false });
    const [added] = seed(1);
    expect(await page({ after: "1", last: "log_id" })).toMatchObject({ entries: [added], reset: false });
  });

  test("정렬되거나 행이 지워지거나 표가 줄면 처음부터 다시 읽는다", async () => {
    const entries = seed(3);
    const at = { after: "4", last: entries[2].log_id };
    values().splice(1, 3, ...[...entries].reverse().map(rowOf));
    expect(await page(at)).toMatchObject({ reset: true, row: 4, last: entries[0].log_id });
    values().splice(2, 1);
    expect(await page(at)).toMatchObject({ reset: true, row: 3 });
    google.maxRows = 3;
    expect(await page(at)).toMatchObject({ reset: true, row: 3 });
  });

  test("많으면 나눠서 주고, 이어 읽으면 빠짐과 겹침이 없다", async () => {
    google.maxRows = 20_000;
    const entries = seed(PAGE_ROWS + 5);
    const first = await page();
    expect(first.more).toBe(true);
    const second = await page({ after: String(first.row), last: first.last });
    expect(second).toMatchObject({ more: false, reset: false });
    expect([...first.entries, ...second.entries].map(({ log_id }) => log_id)).toEqual(
      entries.map(({ log_id }) => log_id),
    );
  });

  test("사람이 망가뜨린 행은 수만 세고, 빈 행은 세지 않는다", async () => {
    const [good] = seed(1);
    const broken = rowOf(sampleLog());
    broken[2] = "어제";
    values().push(["", ""], broken, rowOf(sampleLog({ word_id: "x" })));
    expect(await page()).toMatchObject({ entries: [good], skipped: 2, row: 5 });
  });

  test("자리가 숫자가 아니면 거절한다", async () => {
    for (const after of ["0", "-1", "1:9", "a"]) expect((await get({ after })).status).toBe(400);
  });
});
