// 복습 상태 API를 가짜 Google 서버에 연결해 확인한다.
import { encode } from "next-auth/jwt";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { accountOf } from "@/lib/auth/account";
import { sampleLog } from "@/lib/logs/fixture";
import { TAB_COLUMNS, TAB_NAMES } from "@/lib/store/schema";
import { SheetsClient, type Cell } from "@/lib/store/sheets/client";
import { failure, FakeGoogle, timeout } from "@/lib/store/sheets/fake-google";
import { historyOf } from "@/lib/study/history";
import { toStateRows, type StateRow } from "@/lib/study/states";
import { formatWordId } from "@/lib/words/rules";
import { PUT } from "./route";

const ORIGIN = "http://localhost:3001";
const SECRET = "fake-secret-for-tests";
const OWNER = "owner@example.com";
const ACCOUNT = accountOf({ email: OWNER });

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
const tab = () => google.tabs.get("states")!;
const filled = () => tab().values.slice(1).filter((cells) => cells.some((cell) => cell !== ""));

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

const put = (states: unknown, { account = ACCOUNT, origin = ORIGIN } = {}) =>
  PUT(
    new Request(`${ORIGIN}/api/states`, {
      method: "PUT",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ account, states }),
    }),
  );
const makeRows = (count: number): StateRow[] =>
  toStateRows(
    historyOf(
      Array.from({ length: count }, (_, index) =>
        sampleLog({ word_id: formatWordId({ book: "A", day: 1, no: index + 1 }), word: index === 0 ? "=1+1" : "resume", correct: index % 3 > 0 }),
      ),
    ),
  );
const cellsOf = (rows: readonly StateRow[]): Cell[][] => rows.map((row) => TAB_COLUMNS.states.map((name) => row[name]));

test("통째로 바꾸고, 줄어들면 예전 행을 남기지 않는다. 머리글과 오른쪽 열은 그대로다", async () => {
  tab().values[0].push("내 메모");
  const many = makeRows(5);
  const response = await put(many);
  expect([response.status, await response.json()]).toEqual([200, { saved: 5 }]);
  expect(filled()).toEqual(cellsOf(many));
  tab().values[4][12] = "적어 둔 것";
  expect((await put(many.slice(0, 2))).status).toBe(200);
  expect(filled()).toEqual([...cellsOf(many.slice(0, 2)), [...Array(12).fill(""), "적어 둔 것"]]);
  expect(tab().values[0]).toEqual([...TAB_COLUMNS.states, "내 메모"]);
  expect((await put([])).status).toBe(200);
  expect(filled()).toHaveLength(1);
});

test("탭의 기본 1,000행을 넘으면 같은 요청에서 행을 늘린다", async () => {
  const many = makeRows(2_500);
  expect((await put(many)).status).toBe(200);
  expect(filled()).toEqual(cellsOf(many));
  expect(tab().rowCount).toBe(2_501);
  expect(google.count("structure")).toBe(1);
  expect(google.count("append", "update")).toBe(0);
  // 다시 쓸 때는 늘리지 않는다.
  expect((await put(many.slice(0, 999))).status).toBe(200);
  expect(tab().rowCount).toBe(2_501);
  expect(filled()).toHaveLength(999);
});

test("중간에 실패하면 예전 표가 그대로고, 잠깐 실패한 것은 다시 보내 겹치지 않게 쓴다", async () => {
  const before = makeRows(3);
  await put(before);
  google.intercept("structure", ...Array.from({ length: 5 }, () => failure(429)));
  const refused = await put(makeRows(1_200));
  expect([refused.status, (await refused.json()).code]).toEqual([503, "unavailable"]);
  expect(filled()).toEqual(cellsOf(before));
  google.intercept("structure", ...Array.from({ length: 5 }, () => timeout));
  const lost = await put(makeRows(1_200));
  expect([lost.status, (await lost.json()).code]).toEqual([504, "write_unknown"]);
  google.intercept("structure", timeout, failure(503));
  const after = makeRows(1_200);
  expect((await put(after)).status).toBe(200);
  expect(filled()).toEqual(cellsOf(after));
});

test("주인이 아니거나 다른 계정, 다른 사이트면 시트에 접속하지 않는다", async () => {
  const rows = makeRows(1);
  expect((await put(rows, { account: "other" })).status).toBe(409);
  expect((await put(rows, { origin: "https://evil.example" })).status).toBe(403);
  state.session = undefined;
  expect((await put(rows)).status).toBe(401);
  expect(google.requests).toHaveLength(0);
});

test.each<[string, unknown]>([
  ["목록이 아님", {}],
  ["겹친 단어", [...makeRows(1), ...makeRows(1)]],
  ["객체가 아님", [null]],
  ...([
    ["번호", { word_id: "1" }], ["단어", { word: 1 }], ["없는 날짜", { due: "2026-02-31" }], ["시각", { last_review: "2026-12-28" }],
    ["안정도", { stability: 0 }], ["난이도", { difficulty: null }], ["횟수", { reps: 1.5 }], ["오답이 시도보다 많음", { attempts: 1, wrongs: 2 }],
    ["상태", { state: 4 }], ["오답노트", { in_wrong_note: "TRUE" }],
  ] as const).map(([name, changes]): [string, unknown] => [name, [{ ...makeRows(1)[0], ...changes }, makeRows(2)[1]]]),
])("한 줄이라도 잘못되면 아무것도 쓰지 않는다: %s", async (_name, states) => {
  expect((await put(states)).status).toBe(400);
  expect(google.requests).toHaveLength(0);
});

test("머리글이 바뀌었으면 쓰지 않는다", async () => {
  tab().values[0].reverse();
  expect((await put(makeRows(1))).status).toBe(503);
  expect(google.count("structure")).toBe(0);
});
