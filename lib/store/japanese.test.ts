import { describe, expect, test } from "vitest";
import { TAB_COLUMNS } from "./schema";
import { loadJapanese, readJapaneseTable, readKanjiTable } from "./japanese";
import { SheetsClient, type Cell } from "./sheets/client";
import { FakeGoogle } from "./sheets/fake-google";

type Row = Record<string, Cell>;
const rows = (tab: "kanji" | "japanese", list: Row[]): Cell[][] => [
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
