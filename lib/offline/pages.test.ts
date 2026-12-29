import { expect, test } from "vitest";
import { hasEveryPage, OFFLINE_PAGES, offlinePageOf } from "./pages";

test.each([
  ["/", "/"],
  ["/?x=1", "/"],
  ["/quiz", "/quiz"],
  ["/quiz?scope=range", "/quiz"],
  ["/quiz?scope=wrong", "/quiz?scope=wrong"],
  ["/quiz?scope=today", "/quiz?scope=today"],
  ["/quiz?scope=today&start=1", "/quiz?scope=today"],
  ["/quiz?scope=else", "/quiz"],
  ["/stats", "/stats"],
  ["/settings", "/settings"],
  ["/stats/x", null],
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

test("새 화면을 저장하지 않는 예전 서비스 워커의 준비됐다는 답은 믿지 않는다", () => {
  expect(hasEveryPage({ ready: true })).toBe(false);
  expect(hasEveryPage({ ready: true, pages: OFFLINE_PAGES.slice(1) })).toBe(false);
  expect(hasEveryPage({ ready: true, pages: OFFLINE_PAGES })).toBe(true);
});
