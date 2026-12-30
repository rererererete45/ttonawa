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

test("`questions_이름` 탭은 번호 없이 day와 no로 읽고, 지문은 첫 문제에만 적어도 된다", async () => {
  google.addTab("questions", [[...TAB_COLUMNS.questions], row({ day: 30 })]);
  const choices = ["blim", "blam", "blom", "blum"];
  google.addTab("questions_가짜 실전", [
    ["day", "번호", "유형", "문제", "a", "b", "c", "d", "정답"],
    [1, 2, "", "[Q] Who is the zorp?", ...choices, "b"],
    [1, 1, "", "The zorp opens at nine.\n[Q] What is the zorp?", ...choices, "A"],
    [2, 1, "품사", "The zorp ------- here.", ...choices, "C"],
    [2, 2, "", "The zorp ------- here.", ...choices, "C"],
    [2, 1, "어휘", "The zorp ------- here.", ...choices, "D"],
    [3, 1, "Part 7 독해", "The zorp ------- here.", ...choices, "D"],
  ]);
  google.addTab("questions_머리글 없음", [["문제"], ["x"]]);
  const { questions, skipped } = await read();
  expect(questions.map(({ question_id, set, kind, answer }) => [question_id, set, kind, answer])).toEqual([
    ["P-01-101", undefined, "vocab", 0], ["가짜_실전-01-001", "가짜_실전", "reading", 0], ["가짜_실전-01-002", "가짜_실전", "reading", 1],
    ["가짜_실전-02-001", "가짜_실전", "pos", 2],
  ]);
  expect(questions[2].text).toBe("The zorp opens at nine.\n[Q] Who is the zorp?");
  expect(skipped.map(({ row: at, problem }) => [at, problem])).toEqual([
    [6, "questions_가짜 실전 탭: day와 no가 앞의 행과 같아요"],
    [5, "questions_가짜 실전 탭: 비었거나 읽을 수 없는 칸이 있어요: kind"],
    [7, "questions_가짜 실전 탭: 비었거나 읽을 수 없는 칸이 있어요: question"],
    [1, "questions_머리글 없음 탭: 첫 행에 day, no, a, b, c, d, answer 머리글이 없어요"],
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
