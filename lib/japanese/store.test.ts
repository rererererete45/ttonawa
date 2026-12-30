import { expect, test } from "vitest";
import type { KeptJapanese } from "@/lib/words/device-words";
import { KANJI, WORDS } from "./fixture";
import { JapaneseStore, type JapaneseResult } from "./store";

const body = { kanji: [...KANJI], words: [...WORDS], skipped: [], ready: true };

function setup(answers: JapaneseResult[], before: KeptJapanese | null = null, canKeep = true) {
  const device = { kept: before };
  const etags: (string | null)[] = [];
  const store = new JapaneseStore({
    fetch: async (etag) => {
      etags.push(etag);
      return answers.shift()!;
    },
    loadKept: async () => device.kept,
    keep: async (next) => {
      if (!canKeep) throw new Error("가득 참");
      device.kept = next;
    },
  });
  return { device, etags, store };
}

test("받은 것을 기기에 두고, 다음에는 기기에 둔 것으로 시작한다", async () => {
  const first = setup([{ kind: "ok", etag: '"1"', body }]);
  await first.store.refresh();
  expect(first.store.snapshot()).toMatchObject({ data: body, kept: WORDS.length, loading: false, problem: null });
  const second = setup([{ kind: "same" }], first.device.kept);
  await Promise.all([second.store.refresh(), second.store.refresh()]);
  expect(second.etags).toEqual(['"1"']);
  expect(second.store.snapshot()).toMatchObject({ data: body, kept: WORDS.length, problem: null });
});

test("끊겨도 기기에 둔 것을 계속 쓰고, 저장하지 못하면 알린다", async () => {
  const offline = setup([{ kind: "offline", message: "끊김" }], { ...body, etag: '"1"' });
  await offline.store.refresh();
  expect(offline.store.snapshot()).toMatchObject({ data: body, problem: { kind: "offline" } });
  const full = setup([{ kind: "ok", etag: '"1"', body }], null, false);
  await full.store.refresh();
  expect(full.store.snapshot()).toMatchObject({ data: body, kept: "failed" });
});
