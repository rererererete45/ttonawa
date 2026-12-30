import { expect, test } from "vitest";
import { sampleArticle } from "./fixture";
import { shelvesOf, unitName } from "./shelves";

const article = (id: string, unit: string) => ({ ...sampleArticle("A zorp blims."), id, unit });

test("처음에 적었던 교재 이름을 바른 이름으로 고친다", () => {
  expect(unitName("START LC / 1. Part 1 사진 묘사")).toBe("비밀과외 START / 1. Part 1 사진 묘사");
  expect(unitName("LC 본강의 / 7. Part 3 직업")).toBe("비밀과외 / 7. Part 3 직업");
  expect(unitName("시원스쿨 900+ / UNIT 1. Part 1 인물")).toBe("시원스쿨 900+ / UNIT 1. Part 1 인물");
  expect(unitName("")).toBe("");
});

test("출판사, 교재, 파트, 단원 순서로 묶고 뉴스는 뺀다", () => {
  const shelves = shelvesOf([
    article("1-01", ""),
    article("11-01", "비밀과외 START / 1. Part 1 사진 묘사"), article("11-02", "비밀과외 START / 1. Part 1 사진 묘사"),
    article("12-01", "비밀과외 START / 2. Part 2 의문사"), article("21-01", "비밀과외 / 1. Part 1 인물"),
    article("41-01", "시원스쿨 550+ / DAY 3. Part 2 When·Where"), article("90-01", "시원스쿨 550+ / 실전 모의고사"),
    article("95-01", "지어낸 교재 / 머리말"),
  ]);
  expect(shelves.map(({ name, books }) => [name, books.map(({ title }) => title)])).toEqual([
    ["서아쌤 비밀과외", ["비밀과외 START", "비밀과외"]], ["시원스쿨", ["550+"]], ["다른 교재", ["지어낸 교재"]],
  ]);
  const outline = shelves.flatMap(({ books }) => books.flatMap(({ parts }) =>
    parts.map(({ name, units }) => [name, units.map(({ title, articles }) => [title, articles.length])])));
  expect(outline).toEqual([
    ["Part 1", [["1. 사진 묘사", 2]]], ["Part 2", [["2. 의문사", 1]]], ["Part 1", [["1. 인물", 1]]],
    ["Part 2", [["DAY 3. When·Where", 1]]], ["실전 모의고사", [["실전 모의고사", 1]]], ["", [["머리말", 1]]],
  ]);
});
