import { describe, expect, test } from "vitest";
import { foldWords } from "./places";
import type { Word } from "./rules";
import {
  bookName, booksIn, countSkipped, daysOf, filterWords, groupSkipped, listPos, NO_FILTER, placeOf, toggleBook, topicsByDay, visibleRange,
} from "./view";

const word = (word_id: string, changes: Partial<Word> = {}): Word => {
  const [book, day, no] = word_id.split("-");
  return {
    word_id, book: book as Word["book"], day: Number(day), no: Number(no), topic: "", word: "fake",
    pos: "명사", meaning: "가짜", memo: "", archived: false, updated_at: "", ...changes,
  };
};
// Day 11의 표기 차이는 명세서 3.2에 있는 예시다.
const words = [
  word("A-01-001", { word: "resume", meaning: "이력서", topic: "채용" }),
  word("A-06-017", { word: "resume", pos: "동사", meaning: "재개하다", topic: "회의" }),
  word("A-11-001", { word: "Fake Item", pos: "명사, 동사", topic: "제품개발" }),
  word("B-11-001", { word: "fill out/in", pos: "숙어", topic: "제품소개" }),
  word("D-00-001", { word: "mine", topic: "내 주제" }),
];
const topics = topicsByDay(words);
const ids = (filter: Partial<typeof NO_FILTER>) =>
  filterWords(words, { ...NO_FILTER, ...filter }).map(({ word_id }) => word_id);

test("주제는 A책의 이름으로 보여 주고 내 단어장은 그대로 둔다", () => {
  expect(words.map((each) => placeOf(each, topics))).toEqual([
    "기본 · Day 1 채용",
    "기본 · Day 6 회의",
    "기본 · Day 11 제품개발",
    "800점 · Day 11 제품개발",
    "내 단어장 · 내 주제",
  ]);
  expect(placeOf(word("D-00-002"), topics)).toBe("내 단어장");
  // 책이나 Day를 골라 놓은 목록에서는 그것을 줄마다 되풀이하지 않는다.
  expect(placeOf(words[0], topics, { book: "A" })).not.toContain("기본");
  expect(placeOf(words[0], topics, { book: "A", day: 1 })).toBe("");
});

test("시트에 더한 교재는 이름 그대로 내 단어장 앞에 놓이고, 다른 책에 있는 단어는 거기에 합친다", () => {
  const added = [
    word("해커스_보카-01-001", { word: "zorp", topic: "여행" }),
    word("해커스_보카-31-002", { word: "Resume", meaning: "이력서, 요약" }),
  ];
  const all = foldWords([...words, ...added]);
  expect(all).toHaveLength(words.length + 1);
  expect(all[0].also).toMatchObject([{ book: "해커스_보카", day: 31 }]);
  expect(booksIn(all).map(bookName)).toEqual(["기본", "800점", "해커스 보카", "내 단어장"]);
  expect(placeOf(added[0], topics)).toBe("해커스 보카 · Day 1 여행");
  expect(daysOf(all, topics).map(([day]) => day)).toEqual([1, 6, 11, 31]);
  expect(daysOf(all, topics, ["해커스_보카"])).toEqual([[1, "채용"], [31, ""]]);
  expect(toggleBook(["D", "A"], "해커스_보카")).toEqual(["A", "해커스_보카", "D"]);
  expect(toggleBook(["A", "D"], "A")).toEqual(["D"]);
});

describe("필터와 검색", () => {
  test("조건이 없으면 같은 배열을 돌려준다", () => {
    expect(filterWords(words, NO_FILTER)).toBe(words);
    expect(filterWords(words, { ...NO_FILTER, query: "  " })).toBe(words);
  });
  test.each<[Partial<typeof NO_FILTER>, string[]]>([
    [{ book: "A" }, ["A-01-001", "A-06-017", "A-11-001"]],
    [{ day: 11 }, ["A-11-001", "B-11-001"]],
    [{ pos: "동사" }, ["A-06-017", "A-11-001"]],
    [{ query: " RESUME " }, ["A-01-001", "A-06-017"]],
    [{ query: "재개" }, ["A-06-017"]],
    [{ query: "fake  item" }, ["A-11-001"]],
    [{ query: "이력서".normalize("NFD") }, ["A-01-001"]],
    [{ query: "out/in" }, ["B-11-001"]],
    [{ book: "B", day: 11, pos: "숙어", query: "fill" }, ["B-11-001"]],
    [{ book: "D", day: 1 }, []],
  ])("%j", (filter, expected) => expect(ids(filter)).toEqual(expected));

  test("품사 목록은 하나씩 나눠 많은 순으로 보여 준다", () => {
    expect(listPos(words)).toEqual(["명사", "동사", "숙어"]);
  });
});

describe("비밀과외와 합친 단어", () => {
  const folded = foldWords([
    ...words,
    word("E-02-001", { word: "resume", pos: "동사", meaning: "재개하다" }),
    word("E-01-002", { word: "onlyhere", meaning: "여기만" }),
    word("E-01-001", { word: "fake item", meaning: "모조품" }),
  ].sort((a, b) => (a.word_id < b.word_id ? -1 : 1)));
  const find = (filter: Partial<typeof NO_FILTER>) => filterWords(folded, { ...NO_FILTER, ...filter });

  test("전체에서는 한 번만 나오고, 책을 고르면 그 책의 자리와 뜻으로 순서대로 나온다", () => {
    expect(folded).toHaveLength(words.length + 1);
    const seen = find({ book: "E" });
    expect(seen.map(({ word_id }) => word_id)).toEqual(["A-11-001", "E-01-002", "A-06-017"]);
    expect(seen.map((each) => placeOf(each, topics))).toEqual(["비밀과외 · Day 1", "비밀과외 · Day 1", "비밀과외 · Day 2"]);
    expect(seen[0].meaning).toBe("모조품");
    expect(find({ book: "E", day: 2 }).map(({ word_id }) => word_id)).toEqual(["A-06-017"]);
    expect(find({ book: "A", day: 2 })).toEqual([]);
  });

  test("어느 책의 뜻으로 찾아도 나온다", () => {
    expect(find({ query: "모조" }).map(({ word_id, meaning }) => [word_id, meaning])).toEqual([["A-11-001", "가짜"]]);
  });

  test("비밀과외에만 있는 단어에는 다른 책의 주제를 붙이지 않는다", () => {
    expect(placeOf(folded.at(-1)!, topics)).toBe("비밀과외 · Day 1");
  });

  test("단어가 있는 책만, 정한 순서로 보여 준다", () => {
    expect(booksIn(folded)).toEqual(["A", "B", "E", "D"]);
    expect(booksIn(words)).toEqual(["A", "B", "D"]);
  });
});

test("빠진 행을 이유별로 묶고 모두 센다", () => {
  const skipped = {
    missing_id: 2,
    rows: [
      { row: 7, reason: "bad_cells" as const, problem: "뜻이 비었어요" },
      { row: 5, reason: "duplicate_id" as const, problem: "2행과 겹쳐요" },
      { row: 6, reason: "bad_id" as const, problem: "형식이 달라요" },
    ],
  };
  expect(countSkipped(skipped)).toBe(5);
  const groups = groupSkipped(skipped);
  expect(groups.map(({ title }) => title)).toEqual([
    "번호가 없는 행 2개", "번호가 겹친 행 1개", "번호 형식이 다른 행 1개", "값이 잘못된 행 1개",
  ]);
  expect(groups[0].help).toContain("D-00-001");
  expect(groups[1].details).toEqual(["5행: 2행과 겹쳐요"]);
  expect(groupSkipped({ missing_id: 0, rows: [] })).toEqual([]);
});

test.each([
  [0, 5065, { start: 0, end: 18 }],
  [7200, 5065, { start: 92, end: 118 }],
  [5065 * 72, 5065, { start: 5057, end: 5065 }],
  // 검색으로 줄이 갑자기 줄어도 범위를 벗어나지 않는다.
  [360_000, 3, { start: 0, end: 3 }],
  [0, 0, { start: 0, end: 0 }],
])("스크롤 %d, %d개일 때 보이는 줄만 그린다", (top, count, expected) => {
  expect(visibleRange(top, 720, 72, count)).toEqual(expected);
});
