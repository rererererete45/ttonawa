import { expect, test } from "vitest";
import { rangeOf, wordAt } from "./player";
import {
  articleIdOf, blanksOf, filled, isArticleId, isSame, lastToHear, parseAudio, parseLineId, piecesOf, plainOf, readTimes, secondsOf,
  timesOf, toeicPartOf, writeTimes, type Article, type ListeningResponse,
} from "./rules";
import { sampleArticle, sampleLine } from "./fixture";

test("줄 번호를 읽고, 모양이 다르면 받지 않는다", () => {
  expect(parseLineId("L1-02-013")).toEqual({ book: 1, no: 2, line: 13 });
  expect(articleIdOf({ book: 1, no: 2 })).toBe("1-02");
  expect(parseLineId("L35-02-013")).toEqual({ book: 35, no: 2, line: 13 });
  expect([isArticleId("35-02"), isArticleId("1-02"), isArticleId("135-02"), isArticleId("05-02")]).toEqual([true, true, false, false]);
  for (const id of ["L0-02-001", "L1-00-001", "L1-02-000", "L1-2-1", "A-02-001", "P-02-101", ""]) {
    expect(parseLineId(id), id).toBeNull();
  }
});

test("빈칸을 글과 나누고, 빈칸 뒤의 문장 부호는 글로 남긴다", () => {
  const en = "[[Zorps]] can [[blim up]], they say.";
  expect(piecesOf(en)).toEqual([
    { text: "Zorps", blank: 0 }, { text: " can ", blank: null }, { text: "blim up", blank: 1 }, { text: ", they say.", blank: null },
  ]);
  expect(blanksOf(en)).toEqual(["Zorps", "blim up"]);
  expect(plainOf(en)).toBe("Zorps can blim up, they say.");
});

test.each([
  ["Blim Up", "blim up", true],
  [" blimup ", "blim up", true],
  ["dont", "don't", true],
  ["don’t", "don't", true],
  ["zorp-like", "zorp like", true],
  ["blim", "blim up", false],
  ["", "blim up", false],
  ["!!", "blim up", false],
])("채점: %s / %s", (typed, answer, same) => expect(isSame(typed, answer)).toBe(same));

test("낱말의 시각을 한 칸에 적고 그대로 읽는다", () => {
  const times = [[0, 0.4], null, [1.25, 1.3]] as const;
  expect(writeTimes(times)).toBe("0:0.4 - 1.25:1.3");
  expect(readTimes(writeTimes(times))).toEqual(times);
  for (const cell of ["", "1", "2:1", "a:b", "1:2 x"]) expect(readTimes(cell), cell).toBeNull();
});

test("말하는 낱말에만 불을 켜고, 쉬는 동안에는 끈다", () => {
  const line = { ...sampleLine(1, "One two - three"), times: "10:10.4 10.5:10.9 - 12:12.4" };
  expect([9.9, 10, 10.45, 10.6, 11.1, 11.5, 12.1, 13].map((now) => wordAt(line, now))).toEqual([-1, 0, 0, 1, 1, -1, 3, -1]);
});

test("한 줄만 틀 때 끝소리는 조금 넉넉히, 다음 줄의 첫소리는 들리지 않게 한다", () => {
  const lines = [sampleLine(1, "One two", 0.05), sampleLine(2, "Three four", 1.1), sampleLine(3, "Five six", 9)];
  const near = (index: number) => rangeOf(lines, index).map((each) => Number(each.toFixed(2)));
  expect([near(0), near(1), near(2)]).toEqual([[0, 1.1], [1, 2.28], [8.9, 10.18]]);
});

test("Part 3과 4를 이어 들을 때는 뒤의 물음을 뺀다", () => {
  const article = sampleArticle("One two.", "Three four.", "What is it?");
  const asked = { ...article, lines: article.lines.map((line, index) => ({ ...line, role: index === 2 ? ("Q" as const) : ("M" as const) })) };
  const last = (section: string) => lastToHear({ ...asked, section });
  expect([last("Part 3"), last("Part 4"), last("Part 2"), last("표현"), last("")]).toEqual([1, 1, 2, 2, 2]);
  expect(secondsOf({ ...asked, section: "Part 3" })).toBe(11);
  expect(["Part 1", "Part 4", "Part 5", "표현", "Part 11"].map((section) => toeicPartOf({ section }))).toEqual([1, 4, null, null, null]);
});

test("예전 앱이 기기에 둔 글에는 음원의 번호와 문제를 채운다", () => {
  const before: Partial<Article> = sampleArticle("One two.");
  delete before.unit;
  delete before.track;
  delete before.questions;
  const kept = { articles: [before as Article], skipped: [], ready: true, etag: "x" };
  expect(filled(kept)).toMatchObject({ etag: "x", articles: [{ unit: "", track: before.id, questions: [] }] });
  const now = { ...sampleArticle("One two."), unit: "교재 / 1강", track: "11-01" };
  expect(filled({ ...kept, articles: [now] }).articles).toEqual([now]);
});

test("전에 나눠서 둔 시각도 그대로 읽는다", () => {
  const article = sampleArticle("One two");
  const times = [[10, 10.4], null];
  const old = { articles: [{ ...article, lines: [{ ...article.lines[0], times }] }], skipped: [], ready: true } as unknown as ListeningResponse;
  const [line] = filled(old).articles[0].lines;
  expect(line.times).toBe("10:10.4 -");
  expect(timesOf(line)).toEqual(times);
  expect(timesOf({ ...line, times: "x" })).toEqual([]);
});

test.each([
  ["made-up_file_0001", { file: "made-up_file_0001", bytes: null }],
  [" made-up_file_0001#417-2999 ", { file: "made-up_file_0001", bytes: [417, 2999] }],
  ["made-up_file_0001#2999-417", null],
  ["made-up_file_0001#12", null],
  ["../x", null],
  ["", null],
])("음원의 자리 %j", (cell, expected) => {
  expect(parseAudio(cell)).toEqual(expected);
});
