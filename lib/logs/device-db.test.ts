import "fake-indexeddb/auto";
import { expect, test } from "vitest";
import { openDeviceDb } from "./device-db";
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
