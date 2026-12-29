import { expect, test } from "vitest";
import { offlinePageOf } from "./pages";

test.each([
  ["/", "/"],
  ["/?x=1", "/"],
  ["/quiz", "/quiz"],
  ["/quiz?scope=range", "/quiz"],
  ["/quiz?scope=wrong", "/quiz?scope=wrong"],
  ["/words", "/words"],
  ["/words/new", "/words/new"],
  ["/words/A-01-001", "/words/word"],
  ["/words/A-01-001/more", null],
  ["/signin", null],
  ["/signin?callbackUrl=%2Fquiz", null],
  ["/api/words", null],
  ["/quizzes", null],
])("%s → %s", (path, page) => {
  expect(offlinePageOf(new URL(path, "http://localhost:3001"))).toBe(page);
});
