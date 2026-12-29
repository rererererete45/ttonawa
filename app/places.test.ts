import { expect, test } from "vitest";
import { currentPlace, PLACES } from "./places";

test("메뉴는 오늘, 단어 시험, 실전 문제, 듣기, 단어장, 기록 순서이고 설정은 넓은 화면에만 있다", () => {
  expect(PLACES.filter(({ wideOnly }) => !wideOnly).map(({ label }) => label)).toEqual([
    "오늘", "단어 시험", "실전 문제", "듣기", "단어장", "기록",
  ]);
  expect(PLACES.filter(({ wideOnly }) => wideOnly).map(({ label }) => label)).toEqual(["설정"]);
  expect(new Set(PLACES.map(({ icon }) => icon)).size).toBe(PLACES.length);
});

test("메뉴는 하나만 켜진다. 실전 문제에서 단어 시험까지 켜지지 않는다", () => {
  expect(["/", "/quiz", "/quiz/practice", "/listen/1-01", "/words", "/words/new", "/words/A-01-001", "/stats", "/settings"].map(currentPlace))
    .toEqual(["/", "/quiz", "/quiz/practice", "/listen", "/words", "/words", "/words", "/stats", "/settings"]);
  expect(["/quizzes", "/signin"].map(currentPlace)).toEqual([null, null]);
});
