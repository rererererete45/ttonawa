// 가짜 시트의 기록으로 기억의 모양을 맞춰 본다. 최적화 도구는 진짜를 쓴다.
import { encode } from "next-auth/jwt";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { accountOf } from "@/lib/auth/account";
import { createRandom } from "@/lib/quiz/random";
import { TAB_COLUMNS, TAB_NAMES } from "@/lib/store/schema";
import { SheetsClient } from "@/lib/store/sheets/client";
import { FakeGoogle } from "@/lib/store/sheets/fake-google";
import { recallAfter, scheduleOf } from "@/lib/study/schedule";
import { isMemoryModel } from "@/lib/study/tune";
import { toKstIso } from "@/lib/time";
import { POST } from "./route";

const ORIGIN = "http://localhost:3001";
const SECRET = "fake-secret-for-tests";
const OWNER = "owner@example.com";
const ACCOUNT = accountOf({ email: OWNER });

const state = vi.hoisted(() => ({ session: undefined as string | undefined, client: undefined as unknown }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ getAll: () => (state.session ? [{ name: "ttonawa.session-token", value: state.session }] : []) }),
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
  vi.stubEnv("NEXTAUTH_URL", ORIGIN);
  state.session = await encode({ token: { email: OWNER }, secret: SECRET });
  google = new FakeGoogle();
  for (const name of TAB_NAMES) google.addTab(name, [[...TAB_COLUMNS[name]]]);
  state.client = new SheetsClient(google.config, google.http);
});
afterEach(() => vi.unstubAllEnvs());

/** 기본값보다 훨씬 빨리 잊는 사람의 기록. 닷새마다 한 번씩 푼다. */
function forgetful(words: number, rounds: number): void {
  const random = createRandom(3);
  const start = Date.parse("2026-10-01T03:00:00Z");
  const rows = Array.from({ length: words }, (_, word) => {
    const id = `A-01-${String(word + 1).padStart(3, "0")}`;
    const seen: { time: number; grade: number }[] = [];
    return Array.from({ length: rounds }, (_, round) => {
      const time = start + round * 5 * 86_400_000 + word * 60_000;
      const correct = round === 0 || random.next() < recallAfter(5, scheduleOf(seen)) * 0.45;
      seen.push({ time, grade: correct ? 3 : 1 });
      return TAB_COLUMNS.logs.map((name) => ({
        log_id: `00000000-0000-4000-8000-${String(word * 100 + round).padStart(12, "0")}`, session_id: "s", answered_at: toKstIso(time),
        word_id: id, word: `word${word}`, q_type: "en2ko", scope: "today", attempt: 1, correct, user_answer: "", response_ms: 4000,
        grade: correct ? 3 : 1, device: "android", example_id: "",
      })[name] ?? "");
    });
  }).flat();
  google.tabs.get("logs")!.values.push(...rows);
}

const tune = async (account = ACCOUNT) => POST(new Request(`${ORIGIN}/api/memory`, {
  method: "POST", headers: { "content-type": "application/json", origin: ORIGIN }, body: JSON.stringify({ account }),
}));
const saved = () => google.tabs.get("settings")!.values.find(([key]) => key === "memory_model")?.[1];

test("기록이 모자라면 아무것도 적지 않는다", async () => {
  forgetful(20, 3);
  const response = await tune();
  expect([response.status, (await response.json()).settings.memoryModel]).toEqual([200, null]);
  expect(saved()).toBeUndefined();
});

test("내 기록에 더 잘 맞을 때만 새 값을 쓰고, 많이 잊는 사람에게는 더 일찍 다시 낸다", async () => {
  forgetful(150, 6);
  const { settings: { memoryModel } } = await (await tune()).json();
  expect(isMemoryModel(memoryModel)).toBe(true);
  expect(memoryModel).toMatchObject({ reviews: 750 });
  expect(memoryModel.after).toBeLessThan(memoryModel.before);
  expect(JSON.parse(String(saved()))).toEqual(memoryModel);
  const once = [{ time: 0, grade: 3 }];
  expect(recallAfter(5, scheduleOf(once, "", memoryModel.weights))).toBeLessThan(recallAfter(5, scheduleOf(once)) - 0.1);
}, 60_000);

test("다른 계정이나 로그인하지 않은 요청은 받지 않는다", async () => {
  expect((await tune("someone-else")).status).toBe(409);
  state.session = undefined;
  expect((await tune()).status).toBe(401);
});
