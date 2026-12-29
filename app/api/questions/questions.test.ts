// 실전 문제 API를 가짜 Google 서버에 연결해 확인한다.
import { encode } from "next-auth/jwt";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { sampleQuestion } from "@/lib/practice/fixture";
import type { QuestionsResponse } from "@/lib/practice/rules";
import { toQuestionRow } from "@/lib/store/questions";
import { TAB_COLUMNS } from "@/lib/store/schema";
import { SheetsClient, type Cell } from "@/lib/store/sheets/client";
import { failure, FakeGoogle } from "@/lib/store/sheets/fake-google";
import { GET } from "./route";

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
beforeEach(async () => {
  vi.stubEnv("VERCEL", undefined);
  vi.stubEnv("AUTH_SECRET", SECRET);
  vi.stubEnv("AUTH_GOOGLE_ID", "fake-id");
  vi.stubEnv("AUTH_GOOGLE_SECRET", "fake-google-secret");
  vi.stubEnv("ALLOWED_EMAIL", OWNER);
  vi.stubEnv("NEXTAUTH_URL", "http://localhost:3001");
  state.session = await encode({ token: { email: OWNER }, secret: SECRET });
  google = new FakeGoogle();
  google.addTab("words");
  state.client = new SheetsClient(google.config, google.http);
});
afterEach(() => vi.unstubAllEnvs());

const get = (etag?: string) =>
  GET(new Request("http://localhost:3001/api/questions", { headers: etag ? { "if-none-match": etag } : {} }));
const read = async () => (await (await get()).json()) as QuestionsResponse;
const row = (changes: Parameters<typeof sampleQuestion>[0] = {}): Cell[] => toQuestionRow(sampleQuestion(changes), "");

test("탭이 아직 없어도 오류가 아니다", async () => {
  expect(await read()).toEqual({ questions: [], skipped: [], ready: false });
});

test("Day와 번호 순으로 주고, 읽을 수 없는 행은 빼고 알린다", async () => {
  const { values } = google.addTab("questions", [[...TAB_COLUMNS.questions]]);
  values.push(
    row({ question_id: "P-02-101", day: 2 }), row(), row(), [],
    row({ question_id: "P-03-101", options: ["blim", "", "blom", "blum"] }),
    row({ question_id: "P-04-101", text: "빈칸이 없다" }),
  );
  values.push([...row({ question_id: "P-05-101", archived: true })]);
  const badKind = row({ question_id: "P-06-101" });
  badKind[4] = "문법";
  values.push(badKind);
  const { questions, skipped, ready } = await read();
  expect(ready).toBe(true);
  expect(questions).toEqual([
    sampleQuestion(), sampleQuestion({ question_id: "P-05-101", archived: true }), sampleQuestion({ question_id: "P-02-101", day: 2 }),
  ]);
  expect(skipped).toEqual([
    { row: 4, problem: "번호가 3행과 겹쳐요" },
    { row: 6, problem: "비었거나 읽을 수 없는 칸이 있어요: b" },
    { row: 7, problem: "비었거나 읽을 수 없는 칸이 있어요: question" },
    { row: 9, problem: "비었거나 읽을 수 없는 칸이 있어요: kind" },
  ]);
});

test("바뀌지 않았으면 본문 없이 304를 준다", async () => {
  google.addTab("questions", [[...TAB_COLUMNS.questions], row()]);
  const etag = (await get()).headers.get("etag")!;
  const same = await get(etag);
  expect([same.status, await same.text()]).toEqual([304, ""]);
  google.tabs.get("questions")!.values[1][12] = "고친 해설";
  expect((await get(etag)).status).toBe(200);
});

test("주인이 아니면 막고, 머리글이 다르거나 시트가 응답하지 않으면 오류를 알린다", async () => {
  google.addTab("questions", [["question_id", "번호"]]);
  expect((await get()).status).toBe(409);
  google.intercept("read", failure(403));
  expect((await get()).status).toBe(502);
  state.session = undefined;
  expect((await get()).status).toBe(401);
});
