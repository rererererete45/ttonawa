import { expect, test } from "vitest";
import { DEFAULT_PLAN } from "@/lib/japanese/pace";
import type { ApiResult } from "@/lib/logs/client";
import type { Settings } from "./rules";
import { SettingsStore } from "./store";

type Result = ApiResult<{ settings: Settings }>;
const ok = (dailyWords: number): Result => ({ kind: "ok", body: { settings: { dailyWords, books: null, dailyQuestions: 25, japanesePlan: DEFAULT_PLAN, memoryModel: null } } });
const lost: Result = { kind: "unknown", message: "끊김" };

function setup(server: { load: Result; save?: Result }, kept: Settings | null = null) {
  const device = { kept };
  const store = new SettingsStore({
    api: { load: async () => server.load, save: async () => server.save ?? lost },
    loadKept: async () => device.kept,
    keep: async (settings) => void (device.kept = settings),
  });
  return { device, store, server };
}

test("끊겼을 때는 기기에 둔 설정으로, 기기에도 없으면 기본값으로 동작한다", async () => {
  const kept = { dailyWords: 50, books: ["A"], dailyQuestions: 25, japanesePlan: DEFAULT_PLAN, memoryModel: null } as const;
  const first = setup({ load: lost }, kept);
  await first.store.refresh();
  expect(first.store.snapshot()).toEqual({ settings: kept, known: true, problem: lost });
  const second = setup({ load: lost });
  await second.store.refresh();
  expect(second.store.snapshot()).toMatchObject({ settings: { dailyWords: 20 }, known: false, problem: lost });
});

test("서버의 설정을 기기에 두고, 저장이 확인됐을 때만 바꾼다", async () => {
  const { store, device, server } = setup({ load: ok(30) });
  await store.refresh();
  expect(device.kept?.dailyWords).toBe(30);
  server.save = { kind: "failed", message: "안 됨" };
  expect(await store.save({ dailyWords: 40 })).toEqual(server.save);
  expect(store.snapshot().settings.dailyWords).toBe(30);
  server.save = ok(40);
  expect(await store.save({ dailyWords: 40 })).toBeNull();
  expect([store.snapshot().settings.dailyWords, device.kept?.dailyWords]).toEqual([40, 40]);
});

test("저장하기 전에 보낸 읽기가 늦게 와도 저장한 설정을 덮지 않는다", async () => {
  const { store, server } = setup({ load: ok(20), save: ok(60) });
  let answer: (result: Result) => void = () => undefined;
  (store as unknown as { deps: { api: { load: () => Promise<Result> } } }).deps.api.load = () =>
    new Promise((resolve) => (answer = resolve));
  const reading = store.refresh();
  await new Promise((resolve) => setTimeout(resolve, 0));
  await store.save({ dailyWords: 60 });
  answer(server.load);
  await reading;
  expect(store.snapshot().settings.dailyWords).toBe(60);
});
