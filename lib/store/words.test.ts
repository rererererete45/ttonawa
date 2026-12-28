import { expect, test } from "vitest";
import { TAB_COLUMNS } from "./schema";
import type { Cell } from "./sheets/client";
import { readWordTable } from "./words";

const HEADER: Cell[] = [...TAB_COLUMNS.words];
const row = (id: string, changes: Partial<Record<string, Cell>> = {}): Cell[] => {
  const base: Record<string, Cell | undefined> = {
    word_id: id, book: "", day: "", no: "", topic: "가짜", word: "fake", pos: "명사",
    meaning: "가짜 뜻", memo: "", archived: "", updated_at: "", ...changes,
  };
  return HEADER.map((name) => base[String(name)] ?? "");
};

test("시트에서 직접 적은 칸을 너그럽게 읽고 키 순서로 돌려준다", () => {
  const { words, problems } = readWordTable([
    HEADER,
    row("D-00-1000"),
    row("D-00-002", { day: "00", no: "2", archived: "TRUE", word: 404 }),
    row("A-01-001", { book: "A", day: 1, no: 1, archived: false }),
  ]);
  expect(problems).toEqual([]);
  expect(words.map(({ word_id }) => word_id)).toEqual(["A-01-001", "D-00-002", "D-00-1000"]);
  expect(words[1]).toMatchObject({ book: "D", day: 0, no: 2, archived: true, word: "404" });
});

test("잘못된 행만 건너뛰고 행 번호를 알린다", () => {
  const { words, problems, missingId } = readWordTable([
    HEADER,
    row("A-01-001"),
    [],
    row("", { word: "새 단어" }),
    row("A-01-001"),
    row("bad-id"),
    row("A-01-002", { meaning: " " }),
    row("A-01-003", { day: 2, archived: "예" }),
  ]);
  expect(words).toHaveLength(1);
  expect(missingId).toBe(1);
  expect(problems.map(({ row: at }) => at)).toEqual([5, 6, 7, 8]);
  expect(problems.map(({ reason }) => reason)).toEqual([
    "duplicate_id", "bad_id", "bad_cells", "bad_cells",
  ]);
  expect(problems[3].problem).toContain("day, archived");
});

test("열 순서가 바뀌거나 열이 더 있어도 머리글로 찾는다", () => {
  const swapped = [row("A-01-001", { memo: "메모" })].map((cells) => ["내 열 값", ...cells]);
  const { words, columns } = readWordTable([["내 열", ...HEADER], ...swapped]);
  expect(words[0].memo).toBe("메모");
  expect(columns.get("word_id")).toBe(1);
});
