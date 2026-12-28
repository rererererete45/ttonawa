// 테스트용으로 지어낸 원본. 실제 단어 목록을 옮기지 않는다.
import type { SOURCE_BOOKS } from "./source";

type Row = [number, string, string, string];
export type FakeBook = { name: string; days: { t: string; w: Row[] }[] };

/** Day마다 가짜 단어 하나. A책에는 명세서 3.2의 resume 두 개와 기호로 시작하는 단어를 넣는다. */
export function fakeBooks(): FakeBook[] {
  const book = (name: string, prefix: string): FakeBook => ({
    name,
    days: Array.from({ length: 30 }, (_, index) => ({
      t: `가짜 주제 ${index + 1}`,
      w: [[1, `${prefix}word${index + 1}`, "명사", `가짜 뜻 ${index + 1}`]],
    })),
  });
  const books = [book("책 하나", "a"), book("책 둘", "b"), book("책 셋", "c")];
  books[0].days[0].w = [[1, "resume", "명사", "이력서"]];
  books[0].days[5].w.push([17, "resume", "동사", "재개하다"], [18, "-fake", "숙어", "=1+1"]);
  return books;
}

export const FAKE_COUNTS: typeof SOURCE_BOOKS = [
  { book: "A", name: "책 하나", count: 32 },
  { book: "B", name: "책 둘", count: 30 },
  { book: "C", name: "책 셋", count: 30 },
];

export const toHtml = (data: unknown): string =>
  `<html><script>\nconst DATA = ${JSON.stringify(data)};\nconst $ = id => document.getElementById(id);\nthrow new Error("실행하면 안 된다");\n</script></html>`;
