import { expect, test } from "vitest";
import { sampleArticle } from "@/lib/listening/fixture";
import { writeTimes } from "@/lib/listening/rules";
import { DriveFiles } from "./drive";
import { audioFileOf, loadListeningTable, readListeningTable, withQuestions } from "./listening";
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

const QUESTIONS: Cell[] = [...TAB_COLUMNS.listening_questions];
const asked = (changes: Record<string, Cell> = {}): Cell[] => {
  const base: Record<string, Cell> = {
    line_id: "L11-01-002", a: "A zorp", b: "A blim", c: "A flarn", d: "A grebble", answer: "b", evidence: "L11-01-001",
    note: "지어낸 설명", ...changes,
  };
  return QUESTIONS.map((name) => base[String(name)] ?? "");
};
/** 대화 한 줄과 물음 한 줄. 물음은 지어낸 것이다. */
const talk = (section = "Part 3") => readListeningTable([
  HEADER,
  row(0, { line_id: "L11-01-001", role: "W", section, unit: "지어낸 교재 / 1강" }),
  row(1, { line_id: "L11-01-002", role: "Q" }),
]);

test("토익의 역할과 단원을 읽고, 두 열이 없는 예전 탭도 읽는다", () => {
  expect(talk().articles[0]).toMatchObject({ id: "11-01", section: "Part 3", unit: "지어낸 교재 / 1강", lines: [{ role: "W" }, { role: "Q" }] });
  const old = readListeningTable([HEADER.slice(0, 13), row(0).slice(0, 13)]);
  expect(old.articles[0]).toMatchObject({ unit: "", lines: [{ role: "" }] });
  expect(readListeningTable([HEADER, row(0, { role: "X" })]).skipped).toHaveLength(1);
});

test("한 음원을 나눠 쓰는 편은 첫 편의 번호로 음원을 부른다", () => {
  const { articles } = readListeningTable([
    HEADER, row(0, { line_id: "L12-02-001" }), row(0, { line_id: "L12-01-001" }), row(0, { line_id: "L12-03-001", audio: "other_file_0002" }),
  ]);
  expect(articles.map(({ id, track }) => [id, track])).toEqual([["12-01", "12-01"], ["12-02", "12-01"], ["12-03", "12-03"]]);
});

test("문제를 물음이 있는 편에 붙이고, 맞지 않는 문제만 뺀다", () => {
  const { articles, skipped } = withQuestions(talk(), [QUESTIONS, asked(), [], asked({ archived: true })]);
  expect(skipped).toEqual([]);
  expect(articles[0].questions).toEqual([{
    line_id: "L11-01-002", choices: ["A zorp", "A blim", "A flarn", "A grebble"], answer: 1,
    evidence: ["L11-01-001"], graphic: "", note: "지어낸 설명",
  }]);
  const wrongs: Record<string, Cell>[] = [
    { line_id: "L11-01-001" }, { line_id: "L11-09-001" }, { answer: "E" }, { d: "" }, { d: "A zorp" }, { evidence: "L11-01-009" },
  ];
  for (const wrong of wrongs) {
    const table = withQuestions(talk(), [QUESTIONS, asked(wrong)]);
    expect([table.skipped.length, table.articles[0].questions.length], JSON.stringify(wrong)).toEqual([1, 0]);
  }
  expect(withQuestions(talk(), [QUESTIONS, asked(), asked()]).skipped).toHaveLength(1);
  expect(() => withQuestions(talk(), [["line_id"]])).toThrow("listening_questions 탭의 첫 행");
});

test("Part 2의 문제는 보기를 적지 않고, 정답은 C까지다", () => {
  const blank = { a: "", b: "", c: "", d: "", evidence: "" };
  expect(withQuestions(talk("Part 2"), [QUESTIONS, asked(blank)]).articles[0].questions[0]).toMatchObject({ choices: [], answer: 1 });
  expect(withQuestions(talk("Part 2"), [QUESTIONS, asked({ ...blank, answer: "D" })]).skipped).toHaveLength(1);
  expect(withQuestions(talk("Part 2"), [QUESTIONS, asked()]).skipped).toHaveLength(1);
});

const google = (values?: Cell[][], questions?: Cell[][]) => {
  const fake = new FakeGoogle();
  if (values) fake.tabs.set("listening", { id: 7, values, note: "", protections: [] });
  if (questions) fake.tabs.set("listening_questions", { id: 8, values: questions, note: "", protections: [] });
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
  const { files, asked, fake } = drive(() => new Response("소리", { headers: { "content-length": "6" } }));
  expect(await new Response((await files.open(FILE)).body).text()).toBe("소리");
  expect(asked).toEqual([{ url: `https://www.googleapis.com/drive/v3/files/${FILE}?alt=media`, auth: `Bearer ${FAKE_TOKEN}` }]);
  const body = String(fake.requests.find(({ kind }) => kind === "token")!.init.body);
  const claims = JSON.parse(Buffer.from(new URLSearchParams(body).get("assertion")!.split(".")[1], "base64url").toString());
  expect(claims.scope).toBe("https://www.googleapis.com/auth/drive.readonly");
});

test.each([
  [403, "access_denied"], [404, "access_denied"], [500, "unavailable"], [429, "unavailable"],
])("드라이브가 %i로 답하면 %s로 알리고, Google의 문장은 옮기지 않는다", async (status, code) => {
  const error = await drive(() => new Response(LEAK, { status })).files.open(FILE).catch((each) => each);
  expect(error).toMatchObject({ code });
  expect(String(error)).not.toContain(LEAK);
});

test("끊기거나 너무 큰 음원은 알린다", async () => {
  await expect(drive(() => Promise.reject(new TypeError("x"))).files.open(FILE)).rejects.toMatchObject({ code: "unavailable" });
  const big = () => new Response("x", { headers: { "content-length": String(20 * 1024 * 1024 + 1) } });
  await expect(drive(big).files.open(FILE)).rejects.toMatchObject({ code: "corrupt_data" });
  // 크기를 알려 주지 않아도 보낸다.
  expect((await drive(() => new Response("x")).files.open(FILE)).bytes).toBeNull();
});

test("문제 탭이 없으면 글만, 있으면 문제까지 준다", async () => {
  const lines = [
    HEADER, row(0, { line_id: "L11-01-001", role: "W", section: "Part 3", unit: "지어낸 교재 / 1강" }), row(1, { line_id: "L11-01-002", role: "Q" }),
  ];
  expect((await loadListeningTable(google(lines).client))!.articles[0].questions).toEqual([]);
  expect((await loadListeningTable(google(lines, [QUESTIONS, asked()]).client))!.articles[0].questions).toHaveLength(1);
});
