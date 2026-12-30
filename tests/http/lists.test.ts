import { generateKeyPairSync } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import type { ListeningResponse } from "@/lib/listening/rules";
import { askPacked, readJson } from "@/lib/packed";
import { TAB_COLUMNS } from "@/lib/store/schema";
import type { WordsResponse } from "@/lib/words/rules";
import { cookie, OWNER, sessionFor, startServer, type Server } from "./server";

/** 실제 시트만큼 많아야 큰 응답을 보내는 길을 지난다. */
const LINES = 9_000;
const WORDS = 6_000;
const pad = (value: number, size: number) => String(value).padStart(size, "0");
const table = (tab: "listening" | "words", rows: Record<string, unknown>[]) => {
  const columns: readonly string[] = TAB_COLUMNS[tab];
  return [columns, ...rows.map((row) => columns.map((name) => row[name] ?? ""))];
};

const folder = mkdtempSync(join(tmpdir(), "ttonawa-"));
let server: Server;
let headers: Record<string, string>;
beforeAll(async () => {
  const sheet = join(folder, "sheet.json");
  writeFileSync(sheet, JSON.stringify({
    listening: table("listening", Array.from({ length: LINES }, (_, index) => ({
      line_id: `L${1 + Math.floor(index / 990)}-${pad(1 + (Math.floor(index / 10) % 99), 2)}-${pad(1 + (index % 10), 3)}`,
      en: "The [[zorp]] blimmed a quando over the frindle.", ko: "조르프가 프린들 위에서 콴도를 블림했다.",
      start: index, end: index + 0.9, times: "0:0.1 0.1:0.2 0.2:0.3 0.3:0.4 0.4:0.5 0.5:0.6 0.6:0.7 0.7:0.8",
    }))),
    words: table("words", Array.from({ length: WORDS }, (_, index) => ({
      word_id: `A-${pad(1 + Math.floor(index / 200), 2)}-${pad(1 + (index % 200), 3)}`, book: "A", day: 1 + Math.floor(index / 200), no: 1 + (index % 200),
      word: `zorp ${index}`, pos: "명사", meaning: "지어낸 뜻이 조금 길게 적혀 있다", topic: "지어낸 주제",
    }))),
  }));
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  server = await startServer({
    GOOGLE_SERVICE_ACCOUNT_EMAIL: "made-up@example.com", TEST_SHEET_ID: "made-up-sheet", FAKE_SHEET: sheet,
    GOOGLE_PRIVATE_KEY: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    NODE_OPTIONS: `--import ${resolve("tests/http/fake-sheet.mjs")}`,
  });
  headers = cookie(await sessionFor(OWNER));
});
afterAll(async () => {
  await server?.stop();
  rmSync(folder, { recursive: true, force: true });
});

const ask = (path: string, more: Record<string, string> = {}) => fetch(server.url + path, { headers: { ...headers, ...more } });

// 서버 코드만 부르는 테스트에서는 Next가 응답의 머리글을 고치는 것이 보이지 않는다. 화면이 하는 대로 읽어 본다.
test("듣기의 글이 아무리 커도 화면이 읽을 수 있고, Vercel의 한도보다 작다", async () => {
  const packed = await ask("/api/listening", askPacked());
  expect((await packed.clone().arrayBuffer()).byteLength).toBeLessThan(4_000_000);
  const body = (await readJson<ListeningResponse>(packed))!;
  expect(body.skipped).toEqual([]);
  expect(body.articles.reduce((sum, { lines }) => sum + lines.length, 0)).toBe(LINES);
  // 풀 줄 모르는 예전 화면도 그대로 읽는다.
  expect(await (await ask("/api/listening")).json()).toEqual(body);
  const same = await ask("/api/listening", { ...askPacked(), "if-none-match": packed.headers.get("etag")! });
  expect(same.status).toBe(304);
});

test("단어장도 화면이 읽을 수 있다", async () => {
  const body = await readJson<WordsResponse>(await ask("/api/words"));
  expect(body?.words).toHaveLength(WORDS);
});
