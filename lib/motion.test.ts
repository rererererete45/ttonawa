import { expect, test } from "vitest";
import { moveBetween } from "./motion";

test.each([
  // 목록에서 상세로 들어가고, 단추로든 뒤로 가기로든 돌아온다.
  ["/words", "/words/A-01-001", false, "push"],
  ["/words/A-01-001", "/words", false, "pop"],
  ["/words/A-01-001", "/words", true, "pop"],
  ["/listen", "/listen/part-2", false, "push"],
  ["/ja/words/日", "/ja/words", true, "pop"],
  ["/", "/settings", false, "push"],
  ["/ja/settings", "/ja", true, "pop"],
  // 상세에서 다른 상세로 가면 쌓이고, 돌아오면 하나를 걷는다.
  ["/listen/12-02", "/listen/12-03", false, "push"],
  ["/listen/12-03", "/listen/12-02", true, "pop"],
  // 기록에서 단어를 열었다가 돌아온다.
  ["/stats", "/words/A-01-001", false, "push"],
  ["/words/A-01-001", "/stats", true, "pop"],
  // 앞으로 가기
  ["/words", "/words/A-01-001", true, "push"],
  // 메뉴끼리는 앞뒤가 없다.
  ["/", "/quiz", false, null],
  ["/words", "/listen", true, null],
  ["/words/A-01-001", "/listen", false, null],
  ["/", "/", false, null],
])("%s에서 %s로 (뒤로 가기 %s): %s", (from, to, isBack, move) => {
  expect(moveBetween(from, to, isBack)).toBe(move);
});
