// 기기 두 대, 서버 API, 가짜 시트를 모두 이어 추천과 states 사본을 확인한다.
import "fake-indexeddb/auto";
import { encode } from "next-auth/jwt";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { GET, POST } from "@/app/api/logs/route";
import { PUT } from "@/app/api/states/route";
import { accountOf } from "@/lib/auth/account";
import { logsApi } from "@/lib/logs/client";
import { openDeviceDb } from "@/lib/logs/device-db";
import { sampleLog } from "@/lib/logs/fixture";
import { Recorder } from "@/lib/logs/recorder";
import type { LogEntry } from "@/lib/logs/rules";
import { DEFAULT_SETTINGS } from "@/lib/settings/rules";
import { TAB_COLUMNS, TAB_NAMES } from "@/lib/store/schema";
import { SheetsClient } from "@/lib/store/sheets/client";
import { failure, FakeGoogle } from "@/lib/store/sheets/fake-google";
import type { Word } from "@/lib/words/rules";
import { putStates } from "./client";
import { historyOf } from "./history";
import { DEFAULT_WEIGHTS } from "./schedule";
import { toStateRows } from "./states";
import { Study } from "./study";
import { planToday } from "./today";

const ORIGIN = "http://localhost:3001";
const SECRET = "fake-secret-for-tests";
const OWNER = "owner@example.com";
const ACCOUNT = accountOf({ email: OWNER });
const TODAY = "2026-12-28";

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
/** PUT /api/states가 온 횟수 */
let puts: number;
/** 요청이 오기 직전에 할 일. 한 번만 한다. */
let before: { method: string; run: () => void | Promise<void> } | null;

const WORDS = Array.from({ length: 60 }, (_, index): Word => {
  const no = index + 1;
  return {
    word_id: `A-01-${String(no).padStart(3, "0")}`, book: "A", day: 1, no, topic: "채용", word: `word${no}`, pos: "명사",
    meaning: `가짜 뜻 ${no}`, memo: "", archived: false, updated_at: "",
  };
});

function newDevice(kept = { name: crypto.randomUUID(), mark: { value: null as string | null } }) {
  const device = { online: true };
  const recorder = new Recorder({
    account: ACCOUNT,
    db: openDeviceDb(kept.name),
    api: {
      pull: (...args) => (device.online ? logsApi.pull(...args) : Promise.resolve({ kind: "unknown", message: "" })),
      push: (...args) => (device.online ? logsApi.push(...args) : Promise.resolve({ kind: "unknown", message: "" })),
    },
    lock: (run) => run(),
    announce: () => undefined,
    now: Date.now,
    online: () => device.online,
    later: () => () => undefined,
  });
  const study = new Study({
    recorder,
    put: (rows) => putStates(ACCOUNT, rows),
    mark: { read: () => kept.mark.value, write: (value) => (kept.mark.value = value) },
    now: () => performance.now(),
    pause: () => new Promise((resolve) => setTimeout(resolve, 0)),
  });
  study.use(DEFAULT_WEIGHTS);
  const plan = () =>
    planToday({ words: WORDS, topics: new Map([[1, "채용"]]), history: study.snapshot().history, settings: DEFAULT_SETTINGS, today: TODAY });
  return {
    kept, device, recorder, study, plan,
    /** 지금 추천에서 몇 개를 풀고 시험을 끝낸다. */
    async solve(count: number, changes: Partial<LogEntry> = {}) {
      const end = study.begin();
      const entries = plan().picks.slice(0, count).map(({ word: { word_id, word } }, index) =>
        sampleLog({
          word_id, word, scope: "today", answered_at: `${TODAY}T08:${String(index).padStart(2, "0")}:00.000+09:00`, ...changes,
        }));
      for (const entry of entries) {
        recorder.record(entry);
        study.touch();
      }
      end();
      await this.sync();
      return entries;
    },
    async sync() {
      await recorder.sync();
      await study.settled();
      // 예약한 쓰기가 시작될 틈
      await new Promise((resolve) => setTimeout(resolve, 5));
      await study.settled();
    },
  };
}

const sheet = (tab: string) =>
  google.tabs.get(tab)!.values.slice(1).filter((cells) => cells.some((cell) => cell !== ""));
const logRow = (entry: LogEntry) => TAB_COLUMNS.logs.map((name) => entry[name] ?? "");
/** 시트의 logs만 보고 처음부터 계산한 states */
const expected = (entries: readonly LogEntry[]) =>
  toStateRows(historyOf(entries)).map((row) => TAB_COLUMNS.states.map((name) => row[name]));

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
  puts = 0;
  before = null;
  vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
    const method = init.method ?? "GET";
    if (before?.method === method) {
      const { run } = before;
      before = null;
      await run();
    }
    const headers = { ...(init.headers as Record<string, string>), origin: ORIGIN };
    const request = new Request(ORIGIN + path, { method, headers, body: init.body });
    if (method === "PUT") puts += 1;
    return method === "PUT" ? PUT(request) : method === "POST" ? POST(request) : GET(request);
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("기기 두 대", () => {
  test("한쪽에서 12개를 풀면 다른 쪽에는 이어서 8개가 남고 목록이 같다", async () => {
    const [phone, pc] = [newDevice(), newDevice()];
    await Promise.all([phone.sync(), pc.sync()]);
    expect(pc.plan().left).toBe(20);
    const first = phone.plan().picks.map(({ word }) => word.word_id);
    await phone.solve(12);
    await pc.sync();
    expect(pc.plan()).toMatchObject({ done: 12, left: 8 });
    expect(pc.plan()).toEqual(phone.plan());
    expect(pc.plan().picks.map(({ word }) => word.word_id)).toEqual(first.slice(12));
    await pc.solve(8);
    await phone.sync();
    expect([phone.plan().left, pc.plan().left]).toEqual([0, 0]);
  });

  test("끊긴 채 푼 답을 늦게 올려도 양쪽의 상태가 같고, 시트의 기록만으로 계산한 것과 같다", async () => {
    const [phone, pc] = [newDevice(), newDevice()];
    await Promise.all([phone.sync(), pc.sync()]);
    phone.device.online = false;
    const early = await phone.solve(10, { correct: false, grade: 1 });
    expect(phone.plan()).toMatchObject({ done: 10, left: 10 });
    const late = await pc.solve(5, { answered_at: `${TODAY}T20:00:00.000+09:00` });
    phone.device.online = true;
    await phone.sync();
    await pc.sync();
    expect(pc.study.snapshot().history).toEqual(phone.study.snapshot().history);
    // 같은 단어를 두 기기에서 풀었으므로 서로 다른 단어는 10개다.
    expect(pc.plan()).toMatchObject({ done: 10, left: 10 });
    expect(sheet("states")).toEqual(expected([...late, ...early]));
  });
});

describe("states 사본", () => {
  test("지우고 전체 다시 계산을 누르면 모든 칸이 같게 돌아온다", async () => {
    const phone = newDevice();
    await phone.sync();
    await phone.solve(20);
    const copy = structuredClone(sheet("states"));
    expect(copy).toHaveLength(20);
    google.tabs.get("states")!.values.splice(1);
    expect(await phone.study.rebuild()).toBe("done");
    expect(sheet("states")).toEqual(copy);
    // 기록을 처음 받은 다른 기기에서 계산해도 같다.
    google.tabs.get("states")!.values.splice(1);
    expect(await newDevice().study.rebuild()).toBe("done");
    expect(sheet("states")).toEqual(copy);
  });

  test("시험이 끝난 뒤 한 번만 쓰고, 읽기만 했으면 쓰지 않는다", async () => {
    const phone = newDevice();
    await phone.sync();
    expect(puts).toBe(0);
    const end = phone.study.begin();
    phone.recorder.record(sampleLog());
    phone.study.touch();
    await phone.sync();
    expect([puts, phone.study.snapshot().copy.kind]).toEqual([0, "waiting"]);
    end();
    await phone.sync();
    await phone.sync();
    expect([puts, phone.study.snapshot().copy.kind]).toEqual([1, "idle"]);
  });

  test("올리는 사이에 다른 기기가 올린 기록까지 읽고 쓴다", async () => {
    const phone = newDevice();
    await phone.sync();
    const theirs = sampleLog({ word_id: "A-01-050", word: "word50" });
    before = { method: "POST", run: () => void google.tabs.get("logs")!.values.push(logRow(theirs)) };
    const mine = await phone.solve(3);
    expect(sheet("states")).toEqual(expected([...mine, theirs]));
    expect(puts).toBe(1);
  });

  test("쓰지 못해도 추천은 그대로고, 앱을 다시 열어 기록을 맞추면 다시 쓴다", async () => {
    const phone = newDevice();
    await phone.sync();
    google.intercept("structure", ...Array.from({ length: 5 }, () => failure(429)));
    const mine = await phone.solve(3);
    expect(phone.study.snapshot().copy.kind).toBe("failed");
    expect([puts, sheet("states").length, phone.plan().done]).toEqual([1, 0, 3]);
    const again = newDevice(phone.kept);
    await again.sync();
    expect([puts, again.study.snapshot().copy.kind]).toEqual([2, "idle"]);
    expect(sheet("states")).toEqual(expected(mine));
  });

  test("끊겼거나 못 올린 기록이 있으면 쓰지 않고, 다 올린 뒤에 쓴다", async () => {
    const phone = newDevice();
    await phone.sync();
    phone.device.online = false;
    await phone.solve(3);
    expect(puts).toBe(0);
    phone.device.online = true;
    phone.recorder.record(sampleLog({ word_id: "잘못됨" }));
    await phone.sync();
    // 서버가 받지 않은 기록이 남아 있다.
    expect([puts, phone.recorder.snapshot().pending]).toEqual([0, 1]);
  });
});

describe("전체 다시 계산", () => {
  test("못 올린 기록을 잃지 않고 올린 뒤 계산한다", async () => {
    const phone = newDevice();
    await phone.sync();
    phone.device.online = false;
    const mine = await phone.solve(7);
    expect(await phone.study.rebuild()).toBe("not_read");
    expect(phone.recorder.snapshot().pending).toBe(7);
    expect(phone.study.snapshot().history.size).toBe(7);
    phone.device.online = true;
    expect(await phone.study.rebuild()).toBe("done");
    expect(sheet("logs")).toHaveLength(7);
    expect(sheet("states")).toEqual(expected(mine));
  });

  test("도중에 끊기면 전에 읽은 기록과 못 올린 기록이 모두 남는다", async () => {
    const phone = newDevice();
    await phone.sync();
    await phone.solve(5);
    phone.recorder.record(sampleLog({ word_id: "A-01-060" }));
    google.intercept("read", ...Array.from({ length: 5 }, () => failure(429)));
    expect(await phone.study.rebuild()).toBe("not_read");
    expect(phone.recorder.snapshot()).toMatchObject({ pending: 1, hasRead: true });
    const again = newDevice(phone.kept);
    await again.recorder.refresh();
    expect(again.recorder.snapshot().entries).toHaveLength(6);
  });

  test("시트에서 고치거나 지운 기록이 반영된다", async () => {
    const phone = newDevice();
    await phone.sync();
    const [first, second, ...rest] = await phone.solve(4);
    const { values } = google.tabs.get("logs")!;
    const fixed = { ...second, correct: false, grade: 1 };
    google.tabs.get("logs")!.values = [values[0], logRow(fixed), ...rest.map(logRow)];
    expect(await phone.study.rebuild()).toBe("done");
    expect(phone.study.snapshot().history.has(first.word_id)).toBe(false);
    expect(sheet("states")).toEqual(expected([fixed, ...rest]));
  });
});

test("계산은 조금씩 나눠서 하고, 그동안 바뀐 기록까지 이어서 계산한다", async () => {
  const listeners = new Set<() => void>();
  let entries = Array.from({ length: 200 }, (_, index) => sampleLog({ word_id: `A-01-${String(index + 1).padStart(3, "0")}` }));
  const recorder = {
    subscribe: (listener: () => void) => (listeners.add(listener), () => listeners.delete(listener)),
    snapshot: () => ({ ready: true, entries, sync: { kind: "reading" } }) as never,
    sync: async () => undefined,
    reread: async () => true,
  };
  let [time, pauses] = [0, 0];
  const study = new Study({
    recorder,
    put: async () => ({ kind: "ok", body: { saved: 0 } }),
    mark: { read: () => null, write: () => undefined },
    now: () => (time += 1),
    async pause() {
      pauses += 1;
      if (pauses === 3) {
        entries = [...entries, sampleLog({ word_id: "A-02-001" })];
        for (const listener of listeners) listener();
      }
    },
  });
  // 기억의 모양을 알기 전에는 계산하지 않는다.
  await study.settled();
  expect(study.snapshot().current).toBe(false);
  study.use(DEFAULT_WEIGHTS);
  await study.settled();
  expect(pauses).toBeGreaterThan(15);
  expect(study.snapshot()).toMatchObject({ current: true });
  expect(study.snapshot().history).toEqual(historyOf(entries));
});
