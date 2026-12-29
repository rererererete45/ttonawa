import { describe, expect, test } from "vitest";
import { FAKE_COUNTS, fakeBooks, toHtml, type FakeBook } from "./fixture";
import { formatWordId, parseWordId } from "./rules";
import { readSource, SOURCE_BOOKS, SourceError } from "./source";

test("명세서 3.1의 책별 개수를 기준으로 삼는다", () => {
  expect(SOURCE_BOOKS.map(({ book, count }) => [book, count])).toEqual([
    ["A", 2078],
    ["B", 2033],
    ["C", 954],
  ]);
});

test("코드를 실행하지 않고 원본 표기 그대로 읽는다", () => {
  const words = readSource(toHtml(fakeBooks()), FAKE_COUNTS);
  expect(words).toHaveLength(92);
  expect(words.filter(({ word }) => word === "resume")).toEqual([
    { word_id: "A-01-001", book: "A", day: 1, no: 1, topic: "가짜 주제 1", word: "resume", pos: "명사", meaning: "이력서" },
    { word_id: "A-06-017", book: "A", day: 6, no: 17, topic: "가짜 주제 6", word: "resume", pos: "동사", meaning: "재개하다" },
  ]);
  expect(words.find(({ word }) => word === "-fake")?.meaning).toBe("=1+1");
});

describe("원본이 다르면 멈춘다", () => {
  test.each<[string, (books: FakeBook[]) => void, string]>([
    ["단어가 모자람", (books) => books[1].days[3].w.pop(), "B책의 단어가 30개여야 하는데 29개"],
    ["단어가 많음", (books) => books[2].days[0].w.push([2, "extra", "명사", "추가"]), "C책의 단어가 30개여야 하는데 31개"],
    ["키가 겹침", (books) => (books[0].days[5].w[2][0] = 17), "A-06-017: 키가 겹칩니다"],
    ["빈 뜻", (books) => (books[0].days[0].w[0][3] = " "), "A-01-001: 빈 값이 있습니다 (meaning)"],
    ["빈 주제", (books) => (books[0].days[1].t = ""), "A책 Day 2: 주제가 비었습니다"],
    ["책 이름이 다름", (books) => (books[1].name = "다른 책"), "B책(책 둘)을 찾을 수 없습니다"],
    ["책이 빠짐", (books) => books.pop(), "책이 3권이어야 하는데 2권"],
    ["Day가 빠짐", (books) => books[0].days.pop(), "A책의 Day가 30개여야 하는데 29개"],
    ["번호가 글자", (books) => ((books[0].days[0].w[0] as unknown[])[0] = "1"), "모양이 다릅니다"],
  ])("%s", (_name, change, message) => {
    const books = fakeBooks();
    change(books);
    expect(() => readSource(toHtml(books), FAKE_COUNTS)).toThrow(message);
  });

  test("DATA가 없거나 JSON이 아니면 내용을 보이지 않고 알린다", () => {
    expect(() => readSource("<html></html>", FAKE_COUNTS)).toThrow(SourceError);
    expect(() => readSource("const DATA = [alert('비밀')];\n", FAKE_COUNTS)).toThrow(
      /DATA를 JSON으로 읽을 수 없습니다\.$/,
    );
  });
});

test.each([
  ["A-01-001", { book: "A", day: 1, no: 1 }],
  ["D-00-1000", { book: "D", day: 0, no: 1000 }],
])("키 %s를 오간다", (id, key) => {
  expect(parseWordId(id)).toEqual(key);
  expect(formatWordId(key as Parameters<typeof formatWordId>[0])).toBe(id);
});

test.each(["", "A-1-1", "F-01-001", "A-01-000", "a-01-001", "A-01-0001", "A-01-001 "])(
  "키가 아니다: %j",
  (id) => expect(parseWordId(id)).toBeNull(),
);
