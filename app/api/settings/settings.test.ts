// 설정 API를 가짜 Google 서버에 연결해 확인한다.
import { encode } from "next-auth/jwt";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { DEFAULT_PLAN } from "@/lib/japanese/pace";
import { TAB_COLUMNS, TAB_NAMES } from "@/lib/store/schema";
import { SheetsClient } from "@/lib/store/sheets/client";
import { FakeGoogle } from "@/lib/store/sheets/fake-google";
import { GET, PATCH } from "./route";

const ORIGIN = "http://localhost:3001";
const SECRET = "fake-secret-for-tests";
const OWNER = "owner@example.com";

const state = vi.hoisted(() => ({ session: undefined as string | undefined, client: undefined as unknown }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => (state.session ? [{ name: "ttonawa.session-token", value: state.session }] : []),
  }),
}));
vi.mock("@/lib/store", async (original) => ({
  ...(await original<typeof import("@/lib/store")>()),
  getSheetsClient: () => state.client,
}));

let google: FakeGoogle;
const tab = () => google.tabs.get("settings")!;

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

const get = async () => (await (await GET()).json()) as { settings: unknown };
const patch = (body: unknown, origin = ORIGIN) =>
  PATCH(
    new Request(`${ORIGIN}/api/settings`, {
      method: "PATCH",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );

test("비어 있으면 기본값이고, 저장하면 그 key의 행만 생긴다", async () => {
  expect(await get()).toEqual({ settings: { dailyWords: 20, books: null, dailyQuestions: 25, japanesePlan: DEFAULT_PLAN, memoryModel: null } });
  tab().values.push(["exam_date", "2027-02-01"], ["", ""], ["메모", "=1+1"]);
  const response = await patch({ dailyWords: 30 });
  expect([response.status, await response.json()]).toEqual([200, { settings: { dailyWords: 30, books: null, dailyQuestions: 25, japanesePlan: DEFAULT_PLAN, memoryModel: null } }]);
  expect((await patch({ dailyWords: 200 })).status).toBe(200);
  await patch({ dailyWords: 40, books: ["C", "A"], dailyQuestions: 15 });
  expect(tab().values).toEqual([
    ["key", "value"], ["exam_date", "2027-02-01"], ["", ""], ["메모", "=1+1"], ["daily_words", 40], ["books", "A,C"],
    ["daily_questions", 15],
  ]);
  expect(await get()).toEqual({ settings: { dailyWords: 40, books: ["A", "C"], dailyQuestions: 15, japanesePlan: DEFAULT_PLAN, memoryModel: null } });
  await patch({ books: null });
  expect(tab().values[5]).toEqual(["books", "all"]);
  // 하지 않는 급수는 적지 않는다.
  await patch({ japanesePlan: { N3: 47, N5: 30, N4: 0 } });
  expect(tab().values.at(-1)).toEqual(["japanese_plan", "N5:30,N3:47"]);
  expect(await get()).toMatchObject({ settings: { japanesePlan: { N5: 30, N4: 0, N3: 47, N2: 0, N1: 0, kanji: 0 } } });
  for (const japanesePlan of [{}, { N5: 0 }, { N5: 3 }, { N5: 400 }, { N5: 30.5 }, { N6: 30 }, null, "N5:30"]) {
    expect((await patch({ japanesePlan })).status).toBe(400);
  }
});

test("같은 값이면 쓰지 않고, 동시에 와도 행이 겹치지 않는다", async () => {
  await Promise.all([patch({ dailyWords: 30 }), patch({ dailyWords: 40 }), patch({ books: ["B"] })]);
  expect(tab().values.slice(1).map(([key]) => key)).toEqual(["daily_words", "books"]);
  const writes = google.count("append", "update");
  await patch({ books: ["B"] });
  expect(google.count("append", "update")).toBe(writes);
});

test("시트에서 잘못 적은 값은 기본값으로 읽는다", async () => {
  tab().values.push(["daily_words", "많이"], ["books", "A, Z"], ["daily_words", 50], ["daily_questions", 0]);
  expect(await get()).toEqual({ settings: { dailyWords: 20, books: null, dailyQuestions: 25, japanesePlan: DEFAULT_PLAN, memoryModel: null } });
  tab().values[1][1] = " 50 ";
  tab().values[2][1] = "B, A";
  expect(await get()).toEqual({ settings: { dailyWords: 50, books: ["A", "B"], dailyQuestions: 25, japanesePlan: DEFAULT_PLAN, memoryModel: null } });
});

test.each([
  {}, { dailyWords: 9 }, { dailyWords: 201 }, { dailyWords: 20.5 }, { dailyWords: "20" }, { dailyWords: null },
  { dailyQuestions: 4 }, { dailyQuestions: 61 }, { dailyQuestions: "25" },
  { books: [] }, { books: ["Z"] }, { books: "A" }, { exam_date: "x" }, { dailyWords: 20, target: 1 },
])("정한 키와 값만 받는다: %j", async (body) => {
  const response = await patch(body);
  expect([response.status, (await response.json()).code]).toEqual([400, "invalid_input"]);
  expect(google.requests).toHaveLength(0);
});

test("주인이 아니면 막고, 머리글이 바뀌었으면 건드리지 않는다", async () => {
  expect((await patch({ dailyWords: 30 }, "https://evil.example")).status).toBe(403);
  tab().values[0] = ["value", "key"];
  expect([(await GET()).status, (await patch({ dailyWords: 30 })).status]).toEqual([503, 503]);
  expect(google.count("append", "update")).toBe(0);
  state.session = undefined;
  expect([(await GET()).status, (await patch({ dailyWords: 30 })).status]).toEqual([401, 401]);
});
