import { expect, test } from "vitest";
import { sampleArticle } from "@/lib/listening/fixture";
import { writeTimes } from "@/lib/listening/rules";
import { DriveFiles } from "./drive";
import { audioFileOf, loadListeningTable, readListeningTable } from "./listening";
import { TAB_COLUMNS } from "./schema";
import { SheetsClient, type Cell } from "./sheets/client";
import { FAKE_TOKEN, FakeGoogle, LEAK } from "./sheets/fake-google";

const HEADER: Cell[] = [...TAB_COLUMNS.listening];
const { lines } = sampleArticle("The [[zorp]] sleeps.", "Nobody saw it.");
const FILE = "made-up_file_0001";
const row = (index: number, changes: Record<string, Cell> = {}): Cell[] => {
  const { line_id, en, ko, start, end, times } = lines[index];
  const first: Record<string, Cell> = index === 0 ? { title: "The Zorp", title_ko: "조르프", audio: FILE, terms: "* zorp | 조르프\nsleep | 자다" } : {};
  const base: Record<string, Cell> = { line_id, en, ko, start, end, times: writeTimes(times), ...first, ...changes };
  return HEADER.map((name) => base[String(name)] ?? "");
};

test("편과 줄의 차례로 묶고, 제목과 어휘는 첫 줄에서 읽는다", () => {
  const other = row(0, { line_id: "L1-10-001", audio: "", title: "Later" });
  const { articles, skipped, audio } = readListeningTable([HEADER, row(1), other, row(0), []]);
  expect(skipped).toEqual([]);
  expect(articles.map(({ id, title }) => [id, title])).toEqual([["1-10", "Later"], ["9-01", "The Zorp"]]);
  expect(articles[1]).toMatchObject({
    title_ko: "조르프", lines,
    terms: [{ text: "zorp", meaning: "조르프", isKey: true }, { text: "sleep", meaning: "자다", isKey: false }],
  });
  expect([...audio]).toEqual([["9-01", FILE]]);
  // 음원의 번호는 화면으로 보내는 것에 없다.
  expect(JSON.stringify(articles)).not.toContain(FILE);
});

test("읽지 못한 줄만 빼고 행 번호를 알리며, 숨긴 줄은 조용히 뺀다", () => {
  const { articles, skipped } = readListeningTable([
    HEADER, row(0), row(0), row(1, { line_id: "bad" }), row(1, { times: "0:1" }), row(1, { start: "" }),
    row(1, { en: "The [[ ]] sleeps." }), row(1, { archived: true }), row(1),
  ]);
  expect(skipped.map(({ row: at }) => at)).toEqual([3, 4, 5, 6, 7]);
  expect(articles[0].lines).toHaveLength(2);
  expect(() => readListeningTable([["line_id", "wrong"]])).toThrow("listening 탭의 첫 행");
});

const google = (values?: Cell[][]) => {
  const fake = new FakeGoogle();
  if (values) fake.tabs.set("listening", { id: 7, values, note: "", protections: [] });
  return { fake, client: new SheetsClient(fake.config, fake.http) };
};

test("탭이 없으면 null이고, 음원은 시트에 적힌 편만 준다", async () => {
  expect(await loadListeningTable(google().client)).toBeNull();
  const { client } = google([HEADER, row(0), row(1), row(0, { line_id: "L1-10-001", audio: "../x" })]);
  expect((await loadListeningTable(client))!.articles).toHaveLength(2);
  expect(await audioFileOf(client, "9-01")).toBe(FILE);
  await expect(audioFileOf(client, "1-10")).rejects.toMatchObject({ code: "not_found" });
  await expect(audioFileOf(client, "2-01")).rejects.toMatchObject({ code: "not_found" });
});

function drive(answer: () => Response | Promise<Response>) {
  const fake = new FakeGoogle();
  const asked: { url: string; auth: string | null }[] = [];
  const files = new DriveFiles(fake.config, {
    ...fake.http,
    fetch: async (url, init) => {
      if (!String(url).startsWith("https://www.googleapis.com/drive/")) return fake.http.fetch!(url, init);
      asked.push({ url: String(url), auth: new Headers(init?.headers).get("authorization") });
      return answer();
    },
  });
  return { files, asked, fake };
}

test("드라이브의 파일을 읽기 권한으로만 읽는다", async () => {
  const { files, asked, fake } = drive(() => new Response("소리"));
  expect(new TextDecoder().decode(await files.read(FILE))).toBe("소리");
  expect(asked).toEqual([{ url: `https://www.googleapis.com/drive/v3/files/${FILE}?alt=media`, auth: `Bearer ${FAKE_TOKEN}` }]);
  const body = String(fake.requests.find(({ kind }) => kind === "token")!.init.body);
  const claims = JSON.parse(Buffer.from(new URLSearchParams(body).get("assertion")!.split(".")[1], "base64url").toString());
  expect(claims.scope).toBe("https://www.googleapis.com/auth/drive.readonly");
});

test.each([
  [403, "access_denied"], [404, "access_denied"], [500, "unavailable"], [429, "unavailable"],
])("드라이브가 %i로 답하면 %s로 알리고, Google의 문장은 옮기지 않는다", async (status, code) => {
  const error = await drive(() => new Response(LEAK, { status })).files.read(FILE).catch((each) => each);
  expect(error).toMatchObject({ code });
  expect(String(error)).not.toContain(LEAK);
});

test("끊기거나 너무 큰 음원은 알린다", async () => {
  await expect(drive(() => Promise.reject(new TypeError("x"))).files.read(FILE)).rejects.toMatchObject({ code: "unavailable" });
  await expect(drive(() => new Response(new Uint8Array(4 * 1024 * 1024 + 1))).files.read(FILE)).rejects.toMatchObject({ code: "corrupt_data" });
});
