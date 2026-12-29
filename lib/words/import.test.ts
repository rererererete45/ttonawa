import { beforeEach, expect, test } from "vitest";
import { TAB_COLUMNS } from "@/lib/store/schema";
import { SheetsClient, type Cell } from "@/lib/store/sheets/client";
import { failure, FakeGoogle, timeout } from "@/lib/store/sheets/fake-google";
import { readWordTable } from "@/lib/store/words";
import { FAKE_COUNTS, fakeBooks, toHtml } from "./fixture";
import { runWordsImport } from "./import";
import { readSource, type SourceWord } from "./source";

const source = readSource(toHtml(fakeBooks()), FAKE_COUNTS);
let google: FakeGoogle;
let output: string[];

const run = (words: readonly SourceWord[] = source) =>
  runWordsImport(
    new SheetsClient(google.config, google.http),
    words,
    (line) => output.push(line),
    () => Date.parse("2026-12-28T00:00:00Z"),
  );
const values = () => google.tabs.get("words")!.values;
const table = () => readWordTable(values());

beforeEach(() => {
  google = new FakeGoogle();
  google.addTab("words", [[...TAB_COLUMNS.words]]);
  output = [];
});

/** 1,000행이 넘는 원본. 여러 번에 나눠 쓰는지 볼 때 쓴다. */
const large: SourceWord[] = Array.from({ length: 2500 }, (_, index) => ({
  ...source[0],
  day: 1,
  no: index + 1,
  word_id: `A-01-${String(index + 1).padStart(3, "0")}`,
}));

test("모든 단어를 원본 그대로 넣고, 두 번째에는 쓰지 않는다", async () => {
  expect(await run()).toBe(0);
  const { words, problems, missingId } = table();
  expect(words).toEqual(
    source.map((word) => ({
      ...word,
      memo: "",
      archived: false,
      updated_at: "2026-12-28T09:00:00.000+09:00",
    })),
  );
  expect({ problems, missingId }).toEqual({ problems: [], missingId: 0 });

  const before = structuredClone(values());
  google.requests.length = 0;
  expect(await run()).toBe(0);
  expect(google.count("append", "update", "structure")).toBe(0);
  expect(values()).toEqual(before);
  expect(output.at(-1)).toContain("새로 넣은 단어: 0개");
});

test("시트에서 고친 내용과 직접 추가한 행은 그대로 두고, 지운 단어만 다시 넣는다", async () => {
  await run();
  values()[1][7] = "내가 고친 뜻";
  values()[2][9] = true;
  const [deleted] = values().splice(5, 1);
  const added: Cell[] = ["", "", "", "", "", "my word", "", "내 뜻"];
  values().push(added);
  output = [];

  expect(await run()).toBe(0);
  expect(values()[1][7]).toBe("내가 고친 뜻");
  expect(values()[2][9]).toBe(true);
  expect(values()).toContain(added);
  expect(values().at(-1)![0]).toBe(deleted[0]);
  const text = output.join("\n");
  expect(text).toContain("새로 넣은 단어: 1개");
  expect(text).toContain("word_id가 비어 있어 건너뛴 행: 1개");
  expect(text).toContain("지운 원본 단어는 다시 들어갑니다");
});

test.each([
  ["503", failure(503)],
  ["시간 초과", timeout],
])("중간에 끊겨도 다시 실행하면 빠진 단어만 채운다: %s", async (_name, interceptor) => {
  let appended = 0;
  const { fetch } = google.http;
  google.http.fetch = async (url, init) => {
    // 두 번째 묶음에서 끊는다.
    if (url.includes(":append") && ++appended === 2) return interceptor();
    return fetch!(url, init);
  };
  expect(await run(large)).toBe(1);
  expect(output.at(-1)).toContain("같은 명령을 다시 실행하면 빠진 단어만 채웁니다");
  expect(values()).toHaveLength(1001);

  expect(await run(large)).toBe(0);
  expect(table().words).toHaveLength(2500);
  expect(table().problems).toEqual([]);
});

test("저장됐는데 응답만 끊긴 묶음도 겹치지 않는다", async () => {
  const { fetch } = google.http;
  let cut = false;
  google.http.fetch = async (url, init) => {
    const response = await fetch!(url, init);
    if (url.includes(":append") && !cut) {
      cut = true;
      return timeout();
    }
    return response;
  };
  expect(await run()).toBe(1);
  expect(await run()).toBe(0);
  expect(table().words).toHaveLength(92);
  expect(output.at(-1)).toContain("새로 넣은 단어: 0개");
});

test("이미 겹친 word_id가 있으면 쓰지 않고 멈춘다", async () => {
  values().push(["A-01-001", "A", 1, 1], ["A-01-001", "A", 1, 1]);
  expect(await run()).toBe(1);
  expect(google.count("append")).toBe(0);
  expect(output.at(-1)).toContain("겹친 word_id가 있어 아무것도 쓰지 않았습니다: A-01-001");
});

test("쓴 뒤에 모자라면 실패로 끝낸다", async () => {
  const { fetch } = google.http;
  google.http.fetch = async (url, init) => {
    const response = await fetch!(url, init);
    if (url.includes(":append")) values().pop();
    return response;
  };
  expect(await run()).toBe(1);
  expect(output.join("\n")).toContain("시트에서 확인: A 32개, B 30개, C 29개, 합계 91개");
  expect(output.at(-1)).toContain("원본과 맞지 않습니다");
});

test("머리글이 없으면 쓰지 않는다", async () => {
  google.tabs.get("words")!.values = [["다른 머리글"]];
  expect(await run()).toBe(1);
  expect(google.count("append")).toBe(0);
});

test("비밀과외는 다른 책을 건드리지 않고 E책으로 덧붙는다", async () => {
  await run();
  const before = structuredClone(values());
  output = [];
  const voca: SourceWord[] = [1, 2].map((no) => ({
    word_id: `E-01-00${no}`, book: "E", day: 1, no, topic: "", word: `voca${no}`, pos: "명사", meaning: `비밀 ${no}`,
  }));
  expect(await run(voca)).toBe(0);
  expect(values().slice(0, before.length)).toEqual(before);
  expect(output[0]).toBe("원본: E 2개, 합계 2개");
  const { words, problems } = table();
  expect(problems).toEqual([]);
  expect(words.slice(-2).map(({ word_id }) => word_id)).toEqual(["E-01-001", "E-01-002"]);
});
