import { describe, expect, test } from "vitest";
import { TAB_COLUMNS } from "./schema";
import { loadJapanese, readJapaneseTable, readKanjiTable } from "./japanese";
import { SheetsClient, type Cell } from "./sheets/client";
import { FakeGoogle } from "./sheets/fake-google";

type Row = Record<string, Cell>;
const rows = (tab: "kanji" | "japanese" | "jlpt", list: Row[]): Cell[][] => [
  [...TAB_COLUMNS[tab]], ...list.map((row) => TAB_COLUMNS[tab].map((name) => row[name] ?? "")),
];
const kanji = (changes: Row = {}): Row => ({ kanji: "山", day: 1, no: 1, level: "N5·N4", topic: "자연", hun: "메", eum: "산", kun: "やま", on: "さん", ...changes });
const word = (changes: Row = {}): Row => ({
  word_id: "J-01-001", day: 1, no: 1, kanji: "山", word: "火山", reading: "かざん", ruby: "火[か]山[ざん]", pos: "명사", meaning: "화산", also: "", archived: false, ...changes,
});

describe("kanji 탭", () => {
  test("일차와 번호 순으로 읽고, 잘못된 행은 빼고 알린다", () => {
    const { kanji: list, skipped } = readKanjiTable(rows("kanji", [
      kanji({ kanji: "川", no: 2 }), kanji(), kanji(), kanji({ kanji: "山川" }), kanji({ kanji: "天", day: 31 }), kanji({ kanji: "地", eum: "" }),
    ]));
    expect(list.map((each) => each.kanji)).toEqual(["山", "川"]);
    expect(skipped.map(({ row }) => row)).toEqual([4, 5, 6, 7]);
  });
});

describe("japanese 탭", () => {
  const read = (...list: Row[]) => readJapaneseTable(rows("japanese", list), () => "자연");
  test("번호로 자리를 정하고, 다른 읽기를 나눈다", () => {
    const { words, skipped } = read(word({ word_id: "J-02-003", day: "", no: "", also: "ひやま, かざん" }), {}, word());
    expect(skipped).toEqual([]);
    expect(words.map(({ word_id, day, no, topic }) => [word_id, day, no, topic])).toEqual([["J-01-001", 1, 1, "자연"], ["J-02-003", 2, 3, "자연"]]);
    // 맞는 읽기를 다시 적은 것은 뺀다.
    expect(words[1].ja).toEqual({ reading: "かざん", ruby: "火[か]山[ざん]", also: ["ひやま"], kanji: "山" });
  });
  test.each([
    ["읽기와 ruby가 다르다", { reading: "かさん" }, "ruby"],
    ["낱말과 ruby가 다르다", { word: "火川" }, "ruby"],
    ["읽기에 한자가 들었다", { reading: "火ざん" }, "reading"],
    ["영어 단어의 번호다", { word_id: "A-01-001" }, "word_id"],
    ["31일차다", { word_id: "J-31-001", day: 31 }, "word_id"],
    ["일차가 번호와 다르다", { day: 2 }, "day"],
    ["뜻이 없다", { meaning: " " }, "meaning"],
    ["보관 칸이 이상하다", { archived: "네" }, "archived"],
  ])("%s", (_, changes, name) => {
    const { words, skipped } = read(word(changes));
    expect(words).toEqual([]);
    expect(skipped[0].problem).toContain(name);
  });
  test("번호가 겹치면 앞의 것만 쓴다", () => {
    expect(read(word(), word({ meaning: "다른 뜻" })).words).toMatchObject([{ meaning: "화산" }]);
  });
  test("머리글이 다르면 읽지 않는다", () => {
    expect(() => readJapaneseTable([["번호"]], () => "")).toThrow("첫 행");
  });
});

test("탭이 하나라도 없으면 아직 넣지 않은 것이다", async () => {
  const google = new FakeGoogle();
  const client = new SheetsClient(google.config, google.http);
  google.addTab("kanji", rows("kanji", [kanji()]));
  expect(await loadJapanese(client)).toEqual({ kanji: [], words: [], skipped: [], ready: false });
  google.addTab("japanese", rows("japanese", [word(), word({ word_id: "J-01-002", no: 2, ruby: "" })]));
  const { ready, words, skipped } = await loadJapanese(client);
  expect([ready, words.length, words[0].topic, skipped]).toEqual([true, 1, "자연", [expect.objectContaining({ tab: "japanese", row: 3 })]]);
});

describe("jlpt 탭", () => {
  const google = new FakeGoogle();
  const client = new SheetsClient(google.config, google.http);
  google.addTab("kanji", rows("kanji", [kanji()]));
  google.addTab("japanese", rows("japanese", [word()]));
  const entry = (changes: Row = {}): Row => ({
    word_id: "J-95-001", level: "N5", no: 2, word: "ペン", reading: "ペン", ruby: "ペン", pos: "명사", meaning: "펜",
    example: "ペンで書く。", translation: "펜으로 써요.", ...changes,
  });
  const load = async (...list: Row[]) => {
    google.tabs.delete("jlpt");
    google.addTab("jlpt", rows("jlpt", list));
    return loadJapanese(client);
  };

  test("없어도 한자는 그대로 쓰고, 있으면 쉬운 급수부터 뒤에 붙는다", async () => {
    expect((await loadJapanese(client)).words).toHaveLength(1);
    const { words, skipped } = await load(entry({ word_id: "J-91-001", level: "N1" }), entry());
    expect(words.map(({ word_id }) => word_id)).toEqual(["J-01-001", "J-95-001", "J-91-001"]);
    expect(words[1]).toMatchObject({
      topic: "JLPT N5", meaning: "펜",
      ja: { reading: "ペン", kanji: "", jlpt: { level: "N5", no: 2 }, example: { ja: "ペンで書く。", ko: "펜으로 써요." } },
    });
    expect(skipped).toEqual([]);
  });

  test("한자로도 배우는 단어는 하나로 둔다. 뜻은 그대로이고 급수와 예문이 붙는다", async () => {
    const { words } = await load(entry({ word_id: "J-01-001", level: "N4", no: 7, word: "火山", meaning: "다른 뜻", ruby: "" }));
    expect(words).toHaveLength(1);
    expect(words[0]).toMatchObject({ word_id: "J-01-001", meaning: "화산", ja: { kanji: "山", jlpt: { level: "N4", no: 7 }, example: { ja: "ペンで書く。" } } });
  });

  test("번호와 급수가 다르거나 읽기가 틀린 행은 뺀다", async () => {
    const { words, skipped } = await load(
      entry({ level: "N4" }), entry({ word_id: "J-95-002", reading: "펜" }), entry({ word_id: "J-02-009" }), entry(), entry(),
    );
    expect(words).toHaveLength(2);
    expect(skipped.map(({ tab, row }) => [tab, row])).toEqual([["jlpt", 2], ["jlpt", 3], ["jlpt", 4], ["jlpt", 6]]);
  });
});
