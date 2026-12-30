import "fake-indexeddb/auto";
import { openDB } from "idb";
import { expect, test } from "vitest";
import { DEFAULT_PLAN } from "@/lib/japanese/pace";
import { openDeviceDb } from "@/lib/logs/device-db";
import { sampleLog } from "@/lib/logs/fixture";
import { openDeviceWords, type KeptWords } from "./device-words";

const kept = (word: string): KeptWords => ({
  etag: `"${word}"`,
  words: [{
    word_id: "D-00-001", book: "D", day: 0, no: 1, topic: "", word, pos: "숙어", meaning: "지어낸",
    memo: "", archived: false, updated_at: "",
  }],
  skipped: { missing_id: 0, rows: [] },
});

test("저장한 단어는 다시 열어도 남는다", async () => {
  const name = crypto.randomUUID();
  const device = openDeviceWords(name);
  expect(await device.claim("me")).toBe(true);
  expect(await device.load("me")).toBeNull();
  expect(await device.save("me", kept("a"))).toBe(1);
  const again = openDeviceWords(name);
  expect(await again.claim("me")).toBe(false);
  expect(await again.load("me")).toEqual(kept("a"));
});

test("다른 계정에는 앞 계정의 단어를 주지 않고 지운다", async () => {
  const device = openDeviceWords(crypto.randomUUID());
  await device.claim("me");
  await device.save("me", kept("a"));
  expect(await device.load("you")).toBeNull();
  expect(await device.claim("you")).toBe(true);
  expect(await device.load("you")).toBeNull();
  // 앞 계정으로 열어 둔 화면이 늦게 받은 단어도 저장하지 않는다.
  expect(await device.save("me", kept("b"))).toBeNull();
  await device.claim("me");
  expect(await device.load("me")).toBeNull();
});

test("로그아웃하면 지우고, 로그아웃하기 전에 보낸 요청의 답도 저장하지 않는다", async () => {
  const name = crypto.randomUUID();
  const device = openDeviceWords(name);
  await device.claim("me");
  await device.save("me", kept("a"));
  await device.forget();
  expect(await device.save("me", kept("b"))).toBeNull();
  const db = await openDB(name);
  expect(await db.getAll("kept")).toEqual([]);
  db.close();
});

test("이미 있던 기록 저장소는 단어를 저장하고 지워도 버전과 내용이 그대로다", async () => {
  // 지금 배포된 앱이 만든 것과 같은 저장소를 코드와 따로 만든다.
  const [mine, yours, read] = [sampleLog(), sampleLog(), sampleLog()];
  const before = await openDB("ttonawa", 1, {
    upgrade(db) {
      db.createObjectStore("outbox", { keyPath: "entry.log_id" });
      db.createObjectStore("known", { keyPath: "entry.log_id" });
      db.createObjectStore("meta");
    },
  });
  await before.put("outbox", { account: "me", entry: mine });
  await before.put("outbox", { account: "you", entry: yours });
  await before.put("known", { entry: read, seen: true });
  await before.put("meta", "me", "account");
  await before.put("meta", { row: 2, last: read.log_id }, "cursor");
  await before.put("meta", { ids: [mine.log_id], until: 5 }, "sending me");
  before.close();

  const device = openDeviceWords();
  await device.claim("me");
  await device.save("me", kept("a"));
  await device.forget();

  expect(await openDeviceDb().load("me")).toEqual({
    outbox: [mine],
    others: 1,
    known: [{ entry: read, seen: true }],
    cursor: { row: 2, last: read.log_id },
    sending: { ids: [mine.log_id], until: 5 },
  });
  const after = await openDB("ttonawa");
  expect(after.version).toBe(1);
  expect(await after.count("outbox")).toBe(2);
  after.close();
});

test("설정은 계정마다 따로 보고, 계정이 바뀌거나 로그아웃하면 지운다", async () => {
  const kept = openDeviceWords(crypto.randomUUID());
  const settings = { dailyWords: 30, books: ["A"], dailyQuestions: 25, japanesePlan: DEFAULT_PLAN, memoryModel: null } as const;
  // 로그인한 계정의 기기가 되기 전에는 저장하지 않는다.
  await kept.saveSettings("me", settings);
  expect(await kept.loadSettings("me")).toBeNull();
  await kept.claim("me");
  await kept.saveSettings("me", settings);
  expect(await kept.loadSettings("me")).toEqual(settings);
  expect(await kept.loadSettings("you")).toBeNull();
  await kept.claim("you");
  await kept.claim("me");
  expect(await kept.loadSettings("me")).toBeNull();
  await kept.saveSettings("me", settings);
  await kept.forget();
  expect(await kept.loadSettings("me")).toBeNull();
});

test("예전 버전이 저장한 설정은 없는 칸만 기본값으로 채워 쓴다", async () => {
  const name = crypto.randomUUID();
  const kept = openDeviceWords(name);
  await kept.claim("me");
  await kept.saveSettings("me", { dailyWords: 30, books: null } as never);
  expect(await kept.loadSettings("me")).toEqual({ dailyWords: 30, books: null, dailyQuestions: 25, japanesePlan: DEFAULT_PLAN, memoryModel: null });
});

test("실전 문제도 계정마다 따로 보고, 계정이 바뀌거나 로그아웃하면 지운다", async () => {
  const kept = openDeviceWords(crypto.randomUUID());
  const questions = { questions: [], skipped: [], ready: true, etag: '"q"' };
  await kept.saveQuestions("me", questions);
  expect(await kept.loadQuestions("me")).toBeNull();
  await kept.claim("me");
  await kept.saveQuestions("me", questions);
  expect(await kept.loadQuestions("me")).toEqual(questions);
  expect(await kept.loadQuestions("you")).toBeNull();
  await kept.claim("you");
  await kept.claim("me");
  expect(await kept.loadQuestions("me")).toBeNull();
  await kept.saveQuestions("me", questions);
  await kept.forget();
  expect(await kept.loadQuestions("me")).toBeNull();
});

test("듣기의 글과 음원은 받은 계정에만 주고, 계정이 바뀌거나 로그아웃하면 지운다", async () => {
  const device = openDeviceWords(crypto.randomUUID());
  const listening = { articles: [], skipped: [], ready: true, etag: '"1"' };
  const nothing = { tracks: [], clips: [] };
  await device.claim("me");
  await device.saveListening("me", listening);
  await device.saveAudio("me", "9-01", new Blob(["소리"]));
  expect(await device.loadListening("me")).toEqual(listening);
  expect(await device.loadAudio("me", "9-01")).not.toBeNull();
  // 한 부분만 받은 것은 전체를 받은 것과 섞이지 않는다.
  await device.saveClip("me", "9-02:1.00-9.00", { audio: new Blob(["한 토막"]), offset: 0.98 });
  expect(await device.loadClip("me", "9-02:1.00-9.00")).toMatchObject({ offset: 0.98 });
  expect(await device.keptAudio("me")).toEqual({ tracks: ["9-01"], clips: ["9-02:1.00-9.00"] });
  expect(await device.loadAudio("me", "9-02")).toBeNull();
  expect([await device.loadListening("you"), await device.loadAudio("you", "9-01"), await device.loadClip("you", "9-02:1.00-9.00"), await device.keptAudio("you")]).toEqual([null, null, null, nothing]);
  await device.claim("you");
  await device.saveAudio("me", "9-02", new Blob(["늦게 온 소리"]));
  await device.claim("me");
  expect([await device.loadListening("me"), await device.keptAudio("me")]).toEqual([null, nothing]);
  await device.saveAudio("me", "9-01", new Blob(["소리"]));
  await device.forget();
  await device.claim("me");
  expect(await device.keptAudio("me")).toEqual(nothing);
});
