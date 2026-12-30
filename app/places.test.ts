import { expect, test } from "vitest";
import { currentPlace, isTab, JAPANESE_PLACES, PLACES } from "./places";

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

test("뒤로 가면 앱을 나가는 화면은 아래쪽 탭으로 여는 여섯뿐이다. 그 아래 화면과 설정은 들어온 화면으로 간다", () => {
  expect(["/", "/quiz", "/quiz/practice", "/listen", "/words", "/stats"].every(isTab)).toBe(true);
  expect(["/listen/1-01", "/words/new", "/words/A-01-001", "/settings", "/signin", "/sheet", "/quizzes"].some(isTab)).toBe(false);
});

test("일본어의 메뉴는 네 칸이고, 영어의 메뉴와 함께 켜지지 않는다", () => {
  expect(JAPANESE_PLACES.filter(({ wideOnly }) => !wideOnly).map(({ label }) => label)).toEqual(["오늘", "일본어 시험", "단어장", "기록"]);
  expect(["/ja", "/ja/quiz", "/ja/words", "/ja/words/x", "/ja/stats", "/ja/settings"].map(currentPlace))
    .toEqual(["/ja", "/ja/quiz", "/ja/words", "/ja/words", "/ja/stats", "/ja/settings"]);
  expect(["/ja", "/ja/quiz", "/ja/words", "/ja/stats"].every(isTab)).toBe(true);
  expect(["/ja/words/x", "/ja/settings"].some(isTab)).toBe(false);
});
