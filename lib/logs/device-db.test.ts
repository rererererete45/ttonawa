import "fake-indexeddb/auto";
import { openDB } from "idb";
import { expect, test, vi } from "vitest";
import { openDeviceDb, REPACK_AFTER, type KnownLog } from "./device-db";
import { sampleLog } from "./fixture";

const names = (entries: { log_id: string }[]) => entries.map(({ log_id }) => log_id);

test("저장한 답은 다시 열어도 남고, 다른 계정의 답은 수만 알려 준다", async () => {
  const name = crypto.randomUUID();
  const [a, b] = [sampleLog(), sampleLog()];
  await openDeviceDb(name).add("me", [a]);
  await openDeviceDb(name).add("you", [b]);
  expect(await openDeviceDb(name).load("me")).toEqual({
    outbox: [a], others: 1, known: [], cursor: null, sending: null,
  });
});

test("계정이 바뀌면 읽어 둔 기록만 지우고, 못 올린 답과 보내던 표시는 계정마다 남긴다", async () => {
  const db = openDeviceDb(crypto.randomUUID());
  const [read, mine] = [sampleLog(), sampleLog()];
  await db.load("me");
  await db.add("me", [mine]);
  await db.setSending("me", { ids: [mine.log_id], until: 5 });
  await db.applyPull({ clear: false, entries: [read], cursor: { row: 2, last: read.log_id } });
  expect((await db.load("me")).known).toEqual([{ entry: read, seen: true }]);

  expect(await db.load("you")).toEqual({ outbox: [], others: 1, known: [], cursor: null, sending: null });
  expect(await db.load("me")).toMatchObject({
    outbox: [mine], known: [], cursor: null, sending: { ids: [mine.log_id], until: 5 },
  });
});

test("올라간 답은 옮기고, 처음부터 다시 읽어도 못 올린 답은 지우지 않는다", async () => {
  const db = openDeviceDb(crypto.randomUUID());
  const [a, b, c] = [sampleLog(), sampleLog(), sampleLog()];
  await db.load("me");
  await db.add("me", [a, b]);
  await db.settle([a]);
  let state = await db.load("me");
  expect(names(state.outbox)).toEqual([b.log_id]);
  expect(state.known).toEqual([{ entry: a, seen: false }]);

  await db.applyPull({ clear: true, entries: [c], cursor: { row: 2, last: c.log_id } });
  state = await db.load("me");
  expect(names(state.outbox)).toEqual([b.log_id]);
  expect(state.known).toEqual([{ entry: c, seen: true }]);

  await db.forget();
  state = await db.load("me");
  expect([names(state.outbox), state.known, state.cursor]).toEqual([[b.log_id], [], null]);
});

test("기록이 많으면 묶은 사본으로 꺼내도 한 줄씩 꺼낸 것과 같다", async () => {
  const name = crypto.randomUUID();
  const db = openDeviceDb(name);
  const byId = (known: KnownLog[]) => new Map(known.map((row) => [row.entry.log_id, row]));
  const load = async () => byId((await db.load("me")).known);
  const some = (count: number) => Array.from({ length: count }, () => sampleLog());
  /** 사본에 든 수. 사본은 꺼낸 뒤에 만들므로 잠깐 기다린다. */
  const packed = async (count: number | undefined) => {
    const raw = await openDB(name);
    await vi.waitFor(async () => expect((await raw.get("meta", "pack"))?.length).toBe(count));
    raw.close();
  };

  await load();
  const first = some(REPACK_AFTER + 1);
  await db.applyPull({ clear: false, entries: first, cursor: { row: 2, last: first[0].log_id } });
  expect(await load()).toEqual(byId(first.map((entry) => ({ entry, seen: true }))));
  await packed(first.length);

  // 사본 뒤에 늘어난 것과, 올리기만 한 것도 함께 꺼낸다. 시트에서 다시 읽으면 바뀐다.
  const [later, sent] = [sampleLog(), sampleLog()];
  await db.applyPull({ clear: false, entries: [later], cursor: { row: 3, last: later.log_id } });
  await db.settle([sent]);
  expect(await load()).toEqual(byId([
    ...[...first, later].map((entry) => ({ entry, seen: true })), { entry: sent, seen: false },
  ]));
  await db.applyPull({ clear: false, entries: [sent], cursor: { row: 4, last: sent.log_id } });
  expect((await load()).get(sent.log_id)).toEqual({ entry: sent, seen: true });
  await packed(first.length);

  // 많이 늘면 다시 묶는다.
  const more = some(REPACK_AFTER);
  await db.applyPull({ clear: false, entries: more, cursor: { row: 5, last: more[0].log_id } });
  expect((await load()).size).toBe(first.length + 2 + more.length);
  await packed(first.length + 2 + more.length);

  // 시트에서 고친 기록을 처음부터 다시 읽으면 사본에 남은 예전 것을 쓰지 않는다.
  const edited = first.map((entry) => ({ ...entry, correct: !entry.correct }));
  await db.applyPull({ clear: true, entries: edited, cursor: { row: 2, last: edited[0].log_id } });
  expect(await load()).toEqual(byId(edited.map((entry) => ({ entry, seen: true }))));

  await db.forget();
  await packed(undefined);
  expect((await load()).size).toBe(0);
});

test("사본을 모르는 예전 버전의 화면이 기록을 지웠으면 사본을 쓰지 않는다", async () => {
  const name = crypto.randomUUID();
  const db = openDeviceDb(name);
  const entries = Array.from({ length: REPACK_AFTER + 1 }, () => sampleLog());
  await db.load("me");
  await db.applyPull({ clear: false, entries, cursor: { row: 2, last: entries[0].log_id } });
  await db.load("me");
  const raw = await openDB(name);
  await vi.waitFor(async () => expect(await raw.get("meta", "pack")).toHaveLength(entries.length));
  await raw.clear("known");
  expect((await db.load("me")).known).toEqual([]);
  raw.close();
});
