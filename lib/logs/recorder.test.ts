// 기기 저장소, 전송, 서버 API, 가짜 시트를 모두 이어 놓고 끊김과 유실을 일으킨다.
import "fake-indexeddb/auto";
import { encode } from "next-auth/jwt";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { GET, POST } from "@/app/api/logs/route";
import { accountOf } from "@/lib/auth/account";
import { TAB_COLUMNS, TAB_NAMES } from "@/lib/store/schema";
import { SheetsClient } from "@/lib/store/sheets/client";
import { failure, FakeGoogle, timeout } from "@/lib/store/sheets/fake-google";
import { logsApi } from "./client";
import { openDeviceDb, type DeviceDb } from "./device-db";
import { sampleLog } from "./fixture";
import { Recorder } from "./recorder";
import type { LogEntry } from "./rules";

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

type Handler = (send: () => Promise<Response>) => Promise<Response>;

let google: FakeGoogle;
let now: number;
/** 다음 POST부터 차례로 끼어든다. */
let onPost: Handler[];
let online: boolean;
/** 서버가 받은 POST 하나하나의 log_id */
let posted: string[][];
let browser: ReturnType<typeof newBrowser>;

const lost: Handler = async () => {
  throw new TypeError("Failed to fetch");
};
/** 서버는 처리했는데 답이 오지 않는다. */
const savedButLost: Handler = async (send) => {
  await send();
  throw new TypeError("Failed to fetch");
};

/** 저장소와 잠금을 함께 쓰는 탭들. 기기 하나와 같다. */
function newBrowser() {
  const name = crypto.randomUUID();
  let turn: Promise<unknown> = Promise.resolve();
  const tabs: Recorder[] = [];
  const timers = new Set<{ at: number; run: () => void }>();
  return {
    timers,
    /** 하고 있던 전송이 끝날 때까지 기다린다. */
    async settled() {
      for (let seen: unknown = null; seen !== turn; ) {
        seen = turn;
        await turn;
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    },
    open(changes: { account?: string; db?: Partial<DeviceDb> } = {}): Recorder {
      const tab: Recorder = new Recorder({
        account: changes.account ?? ACCOUNT,
        db: { ...openDeviceDb(name), ...changes.db },
        api: logsApi,
        lock: (run) => {
          const result = turn.then(run);
          turn = result.catch(() => undefined);
          return result;
        },
        announce: () => {
          for (const each of tabs) if (each !== tab) void each.refresh();
        },
        now: () => now,
        online: () => online,
        later: (run, ms) => {
          const timer = { at: now + ms, run };
          timers.add(timer);
          return () => timers.delete(timer);
        },
      });
      tabs.push(tab);
      return tab;
    },
    /** 새로 고침: 메모리와 예약해 둔 일이 사라진다. */
    reload() {
      timers.clear();
      tabs.length = 0;
    },
  };
}

/** 시간을 흘려보내며 예약한 일을 차례로 실행한다. */
async function pass(ms: number) {
  const end = now + ms;
  for (;;) {
    const [next] = [...browser.timers].sort((a, b) => a.at - b.at);
    if (!next || next.at > end) break;
    browser.timers.delete(next);
    now = Math.max(now, next.at);
    next.run();
    await browser.settled();
  }
  now = end;
}

const answer = (tab: Recorder, count: number) => {
  const entries = Array.from({ length: count }, () => sampleLog());
  for (const entry of entries) tab.record(entry);
  return entries;
};
const idsOf = (entries: readonly LogEntry[]) => entries.map(({ log_id }) => log_id).sort();
const inSheet = () => google.tabs.get("logs")!.values.slice(1).map(([id]) => String(id)).sort();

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
  now = Date.parse("2026-12-28T00:00:00Z");
  onPost = [];
  online = true;
  posted = [];
  browser = newBrowser();
  vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
    if (!online) return lost(async () => new Response());
    const headers = { ...(init.headers as Record<string, string>), origin: ORIGIN };
    const request = new Request(ORIGIN + path, { method: init.method, headers, body: init.body });
    if (init.method !== "POST") return GET(request);
    const send = () => {
      const { entries } = JSON.parse(init.body as string) as { entries: LogEntry[] };
      posted.push(entries.map(({ log_id }) => log_id));
      return POST(request);
    };
    const handler = onPost.shift();
    return handler ? handler(send) : send();
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("언제 올리는가", () => {
  test("20문제마다 한 묶음으로 올린다", async () => {
    const tab = browser.open();
    const first = answer(tab, 19);
    await tab.refresh();
    expect(tab.snapshot()).toMatchObject({ pending: 19, unwritten: 0, sync: { kind: "idle" } });
    expect(posted).toHaveLength(0);
    const last = answer(tab, 1);
    await vi.waitFor(() => expect(tab.snapshot().pending).toBe(0));
    expect(posted).toHaveLength(1);
    expect(inSheet()).toEqual(idsOf([...first, ...last]));
  });

  test("끊긴 채로 20문제를 풀고 새로 고쳐도, 다시 연결되면 빠짐과 중복이 없다", async () => {
    online = false;
    const entries = answer(browser.open(), 20);
    await vi.waitFor(async () => {
      const tab = browser.open();
      await tab.refresh();
      expect(tab.snapshot().pending).toBe(20);
    });
    browser.reload();
    const tab = browser.open();
    await tab.sync();
    expect(tab.snapshot()).toMatchObject({ pending: 20, sync: { kind: "offline" } });
    online = true;
    await tab.sync();
    expect(tab.snapshot()).toMatchObject({ pending: 0, hasRead: true, sync: { kind: "idle" } });
    expect(inSheet()).toEqual(idsOf(entries));
  });

  test("많이 쌓이면 서버의 한도 안에서 나눠 보낸다", async () => {
    const tab = browser.open();
    online = false;
    const entries = Array.from({ length: 230 }, (_, index) =>
      sampleLog({ user_answer: "가".repeat(index % 2 ? 500 : 1) }),
    );
    for (const entry of entries) tab.record(entry);
    online = true;
    await tab.sync();
    expect(tab.snapshot()).toMatchObject({ pending: 0, sync: { kind: "idle" } });
    expect(posted.length).toBeGreaterThan(3);
    expect(inSheet()).toEqual(idsOf(entries));
  });
});

describe("전송이 잘못될 때", () => {
  test.each<[string, Handler]>([
    ["보내다 끊김", lost],
    ["저장됐는데 답을 잃음", savedButLost],
    ["이유 없는 502", async () => new Response("<html>", { status: 502 })],
    ["저장된 뒤 504", async (send) => {
      await send();
      return new Response("", { status: 504 });
    }],
    ["답이 JSON이 아닌 200", async (send) => {
      await send();
      return new Response("<html>");
    }],
  ])("%s: 확인한 뒤에만 다시 보내고, 빠짐과 중복이 없다", async (_name, handler) => {
    const tab = browser.open();
    const entries = answer(tab, 5);
    onPost = [handler];
    await tab.sync();
    expect(tab.snapshot().sync.kind).toBe("checking");
    // 서버가 아직 처리하고 있을 수 있는 동안에는 다시 보내지 않는다.
    const sent = posted.length;
    await pass(34_000);
    expect(posted).toHaveLength(sent);
    await pass(5_000);
    expect(tab.snapshot()).toMatchObject({ pending: 0, sync: { kind: "idle" } });
    expect(inSheet()).toEqual(idsOf(entries));
    expect(posted).toHaveLength(1);
  });

  test("시트가 늦게 저장해도, 새로 고친 뒤에도 두 번 넣지 않는다", async () => {
    const entries = answer(browser.open(), 0);
    const tab = browser.open();
    entries.push(...answer(tab, 3));
    let late = () => Promise.resolve(new Response());
    onPost = [async (send) => ((late = send), lost(send))];
    await tab.sync();
    browser.reload();
    const next = browser.open();
    await next.sync();
    expect(next.snapshot()).toMatchObject({ pending: 3, sync: { kind: "checking" } });
    now += 25_000;
    await late();
    await next.sync();
    expect(next.snapshot()).toMatchObject({ pending: 0, sync: { kind: "idle" } });
    expect(inSheet()).toEqual(idsOf(entries));
  });

  test("Google의 429와 5xx: 간격을 늘려 다시 보내고 빠짐과 중복이 없다", async () => {
    const tab = browser.open();
    const entries = answer(tab, 4);
    google.intercept("append", ...Array.from({ length: 10 }, () => failure(429)), failure(503), timeout);
    await tab.sync();
    expect(tab.snapshot()).toMatchObject({ pending: 4, sync: { kind: "failed" } });
    const gaps: number[] = [];
    while (tab.snapshot().pending > 0) {
      const [next] = [...browser.timers].map(({ at }) => at);
      gaps.push(next - now);
      await pass(next - now);
      expect(gaps.length).toBeLessThan(30);
    }
    expect(gaps[1]).toBeGreaterThan(gaps[0]);
    expect(inSheet()).toEqual(idsOf(entries));
  });

  test("확인을 기다리다 읽기가 한 번 실패해도 오래 미루지 않는다", async () => {
    const tab = browser.open();
    const entries = answer(tab, 3);
    onPost = [lost];
    await tab.sync();
    await pass(32_000);
    google.intercept("read", ...Array.from({ length: 5 }, () => failure(429)));
    await pass(8_000);
    expect(tab.snapshot()).toMatchObject({ pending: 0, sync: { kind: "idle" } });
    expect(inSheet()).toEqual(idsOf(entries));
  });

  test("서버가 거절한 기록은 남겨 두고 나머지는 올린다", async () => {
    const tab = browser.open();
    const [good] = answer(tab, 1);
    tab.record(sampleLog({ word_id: "잘못됨" }));
    await tab.sync();
    expect(tab.snapshot()).toMatchObject({ pending: 1, rejected: 1, sync: { kind: "idle" } });
    expect(inSheet()).toEqual([good.log_id]);
  });
});

describe("탭과 계정", () => {
  test("탭 두 개가 함께 올려도 한 번씩만 보내고, 서로의 기록을 안다", async () => {
    const [a, b] = [browser.open(), browser.open()];
    const entries = [...answer(a, 20), ...answer(b, 20)];
    await Promise.all([a.sync(), b.sync(), a.sync()]);
    expect(posted.flat().sort()).toEqual(idsOf(entries));
    expect(inSheet()).toEqual(idsOf(entries));
    await Promise.all([a.refresh(), b.refresh()]);
    for (const tab of [a, b]) {
      expect(tab.snapshot().pending).toBe(0);
      expect(idsOf(tab.snapshot().entries)).toEqual(idsOf(entries));
    }
  });

  test("로그인이 만료돼도 기록은 남고, 다시 로그인하면 올라간다", async () => {
    const tab = browser.open();
    const entries = answer(tab, 3);
    const { session } = state;
    state.session = undefined;
    await tab.sync();
    expect(tab.snapshot()).toMatchObject({ pending: 3, sync: { kind: "signed_out" } });
    expect(browser.timers.size).toBe(0);
    state.session = session;
    await tab.sync();
    expect(tab.snapshot()).toMatchObject({ pending: 0, sync: { kind: "idle" } });
    expect(inSheet()).toEqual(idsOf(entries));
  });

  test("다른 계정으로는 올리지 않고, 원래 계정으로 돌아오면 올라간다", async () => {
    const tab = browser.open();
    const entries = answer(tab, 3);
    await tab.refresh();
    vi.stubEnv("ALLOWED_EMAIL", "second@example.com");
    state.session = await encode({ token: { email: "second@example.com" }, secret: SECRET });
    // 화면은 예전 계정으로 열려 있다.
    await tab.sync();
    expect(tab.snapshot()).toMatchObject({ pending: 3, sync: { kind: "other_account" } });
    // 새 계정으로 다시 연다.
    const other = browser.open({ account: accountOf({ email: "second@example.com" }) });
    await other.sync();
    expect(other.snapshot()).toMatchObject({ pending: 0, others: 3, entries: [] });
    expect(inSheet()).toEqual([]);

    vi.stubEnv("ALLOWED_EMAIL", OWNER);
    state.session = await encode({ token: { email: OWNER }, secret: SECRET });
    await browser.open().sync();
    expect(inSheet()).toEqual(idsOf(entries));
  });
});

describe("기기 저장 실패", () => {
  const broken = async () => {
    throw new DOMException("", "QuotaExceededError");
  };

  test("숨기지 않고 알리며, 메모리에 있는 것을 올린다", async () => {
    const tab = browser.open({ db: { add: broken, settle: broken, applyPull: broken, setSending: broken } });
    const entries = answer(tab, 3);
    await tab.refresh();
    expect(tab.snapshot()).toMatchObject({ pending: 3, unwritten: 3, storageBroken: true });
    await tab.sync();
    expect(tab.snapshot()).toMatchObject({ pending: 0, unwritten: 0, sync: { kind: "idle" } });
    expect(inSheet()).toEqual(idsOf(entries));
  });

  test("저장소를 아예 열지 못해도 올리고, 결과를 모르면 확인부터 한다", async () => {
    const tab = browser.open({
      db: { load: broken, add: broken, settle: broken, applyPull: broken, setSending: broken },
    });
    const entries = answer(tab, 3);
    onPost = [savedButLost];
    await tab.sync();
    expect(tab.snapshot()).toMatchObject({ ready: true, pending: 3, sync: { kind: "checking" } });
    await pass(10_000);
    expect(tab.snapshot()).toMatchObject({ pending: 0, sync: { kind: "idle" } });
    expect(inSheet()).toEqual(idsOf(entries));
  });

  test("다시 저장할 수 있게 되면 밀린 답을 저장한다", async () => {
    let full = true;
    const real = openDeviceDb(crypto.randomUUID());
    const tab = browser.open({
      db: { ...real, add: (...args) => (full ? broken() : real.add(...args)) },
    });
    answer(tab, 2);
    await tab.refresh();
    full = false;
    answer(tab, 1);
    await tab.refresh();
    expect(tab.snapshot()).toMatchObject({ pending: 3, unwritten: 0, storageBroken: false });
    expect((await real.load(ACCOUNT)).outbox).toHaveLength(3);
  });
});

describe("다른 기기의 기록 읽기", () => {
  test("새 행만 합치고, 시트가 정렬되거나 행이 지워지면 처음부터 다시 읽는다", async () => {
    const tab = browser.open();
    const mine = answer(tab, 3);
    await tab.sync();
    const rows = google.tabs.get("logs")!.values;
    const row = (entry: LogEntry) => TAB_COLUMNS.logs.map((name) => entry[name] ?? "");
    const theirs = [sampleLog(), sampleLog()];
    rows.push(...theirs.map(row));
    await tab.sync();
    expect(idsOf(tab.snapshot().entries)).toEqual(idsOf([...mine, ...theirs]));

    // 새 행이 위로 올라가고 읽던 자리의 행은 그대로인 정렬
    const late = sampleLog();
    const [header, ...body] = rows;
    google.tabs.get("logs")!.values = [header, row(late), ...body.slice(1, 5), body[0]];
    await tab.sync();
    expect(idsOf(tab.snapshot().entries)).toEqual(idsOf([...mine, ...theirs, late]));

    google.tabs.get("logs")!.values.splice(1, 2);
    const left = inSheet();
    await tab.sync();
    expect(idsOf(tab.snapshot().entries)).toEqual(left);
    browser.reload();
    const again = browser.open();
    await again.refresh();
    expect(idsOf(again.snapshot().entries)).toEqual(left);
  });

  test("로그아웃하면 읽어 둔 기록만 지우고 못 올린 기록은 남긴다", async () => {
    const tab = browser.open();
    answer(tab, 2);
    await tab.sync();
    const [left] = answer(tab, 1);
    await tab.forget();
    browser.reload();
    const again = browser.open();
    await again.refresh();
    expect(again.snapshot()).toMatchObject({ entries: [left], pending: 1, hasRead: false });
  });
});
