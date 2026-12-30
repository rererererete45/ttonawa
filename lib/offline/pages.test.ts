import { expect, test } from "vitest";
import { holdLock, knowsEveryQuiz, offlinePageOf, QUIZ_LOCK, QUIZ_SCREEN_LOCK } from "./pages";

test.each([
  ["/", "/"],
  ["/?x=1", "/"],
  ["/quiz", "/quiz"],
  ["/quiz?scope=range", "/quiz"],
  ["/quiz?scope=wrong", "/quiz?scope=wrong"],
  ["/quiz?scope=today", "/quiz?scope=today"],
  ["/quiz?scope=today&start=1", "/quiz?scope=today"],
  ["/quiz?scope=else", "/quiz"],
  ["/quiz/practice", "/quiz/practice"],
  ["/quiz/other", null],
  ["/listen", "/listen"],
  ["/listen/1-02", "/listen/article"],
  ["/listen/1-02/more", null],
  ["/stats", "/stats"],
  ["/settings", "/settings"],
  ["/stats/x", null],
  ["/words", "/words"],
  ["/words/new", "/words/new"],
  ["/words/A-01-001", "/words/word"],
  ["/words/A-01-001/more", null],
  ["/ja", "/ja"],
  ["/ja/quiz?day=3", "/ja/quiz"],
  ["/ja/quiz?scope=today&start=1", "/ja/quiz?scope=today"],
  ["/ja/words?day=3", "/ja/words"],
  ["/ja/words/%E5%B1%B1", "/ja/words/kanji"],
  ["/ja/stats", "/ja/stats"],
  ["/ja/settings", "/ja/settings"],
  ["/ja/listen", null],
  ["/signin", null],
  ["/signin?callbackUrl=%2Fquiz", null],
  ["/api/words", null],
  ["/quizzes", null],
])("%s → %s", (path, page) => {
  expect(offlinePageOf(new URL(path, "http://localhost:3001"))).toBe(page);
});

const at = (...paths: string[]) => paths.map((path) => `http://localhost:3001${path}`);

test("푸는 중인지 알 수 없는 예전 버전의 시험 화면이 있으면 새 버전으로 바꾸지 않는다", () => {
  expect(knowsEveryQuiz(at("/", "/words"), [])).toBe(true);
  expect(knowsEveryQuiz(at("/quiz"), [QUIZ_SCREEN_LOCK])).toBe(true);
  expect(knowsEveryQuiz(at("/", "/quiz?scope=today"), ["ttonawa.logs", undefined])).toBe(false);
  expect(knowsEveryQuiz(at("/quiz", "/quiz?scope=wrong"), [QUIZ_SCREEN_LOCK])).toBe(false);
  expect(knowsEveryQuiz(at("/quiz", "/ja/quiz"), [QUIZ_SCREEN_LOCK])).toBe(false);
});

test("시험을 푸는 창이 하나라도 있으면 바꾸는 잠금을 얻지 못한다", async () => {
  const free = () =>
    navigator.locks.request(QUIZ_LOCK, { ifAvailable: true }, async (lock) => lock !== null);
  const [first, second] = [holdLock(QUIZ_LOCK), holdLock(QUIZ_LOCK)];
  await expect.poll(free).toBe(false);
  first();
  expect(await free()).toBe(false);
  second();
  await expect.poll(free).toBe(true);
});
