import { beforeEach, expect, test } from "vitest";
import { readQuestionTable } from "@/lib/store/questions";
import { TAB_COLUMNS } from "@/lib/store/schema";
import { SheetsClient, type Cell } from "@/lib/store/sheets/client";
import { failure, FakeGoogle, timeout } from "@/lib/store/sheets/fake-google";
import { makeQuestions, sampleQuestion } from "./fixture";
import { runQuestionsImport } from "./import";
import type { Question } from "./rules";

const source: Question[] = [
  sampleQuestion({ ko: "지어낸 해석", note: "=1+1", terms: [{ text: "zorp", meaning: "뜻", isKey: true }] }),
  sampleQuestion({
    question_id: "T-01-010", no: 2, kind: "part7", answer: 3,
    text: 'A zorp plan.\n[Q] The word "zorp" is closest in meaning to',
  }),
];
let google: FakeGoogle;
let output: string[];
const run = (questions: readonly Question[] = source) =>
  runQuestionsImport(
    new SheetsClient(google.config, google.http), questions, (line) => output.push(line),
    () => Date.parse("2026-12-29T00:00:00Z"),
  );
const values = () => google.tabs.get("questions")!.values;

beforeEach(() => {
  google = new FakeGoogle();
  google.addTab("words", [["남길 값"]]);
  output = [];
});

test("탭이 없으면 만들어 원본 그대로 넣고, 두 번째에는 쓰지 않는다", async () => {
  expect(await run()).toBe(0);
  expect(values()[0]).toEqual([...TAB_COLUMNS.questions]);
  expect(values()[1]).toEqual([
    "P-01-101", 1, 1, 5, "어휘", source[0].text, "blim", "blam", "blom", "blum", "A", "지어낸 해석", "=1+1",
    "* zorp | 뜻", false, "2026-12-29T09:00:00.000+09:00",
  ]);
  expect(readQuestionTable(values())).toMatchObject({ questions: source, skipped: [] });
  expect(google.tabs.get("words")!.values).toEqual([["남길 값"]]);
  google.requests.length = 0;
  expect(await run()).toBe(0);
  expect(google.count("append", "update", "structure")).toBe(0);
  expect(output.at(-1)).toContain("새로 넣은 문제: 0문제");
});

test("시트에서 고친 문제는 그대로 두고 빠진 문제만 넣는다", async () => {
  await run();
  values()[1][12] = "내가 고친 해설";
  values().splice(2, 1);
  expect(await run()).toBe(0);
  expect(values().map(([id, ...cells]) => [id, cells[11]])).toEqual([["question_id", "note"], ["P-01-101", "내가 고친 해설"], ["T-01-010", ""]]);
});

test("여러 번에 나눠 넣다 끊겨도 다시 실행하면 이어서 채운다", async () => {
  const large = makeQuestions(30, Array.from({ length: 20 }, () => "vocab" as const));
  google.intercept("append", () => (values().push(...[]), failure(500)()));
  expect(await run(large)).toBe(1);
  expect(output.at(-1)).toContain("다시 실행하면 빠진 문제만 채웁니다");
  expect(await run(large)).toBe(0);
  expect(values()).toHaveLength(601);
  google.intercept("append", timeout);
  expect(await run([...large, source[1]])).toBe(1);
});

test("겹친 번호나 다른 머리글이 있으면 아무것도 쓰지 않는다", async () => {
  await run();
  const row = [...values()[1]] as Cell[];
  values().push(row);
  google.requests.length = 0;
  expect(await run([...source, sampleQuestion({ question_id: "P-02-101" })])).toBe(1);
  values().pop();
  values()[0][5] = "문제";
  expect(await run()).toBe(1);
  expect(output.at(-1)).toContain("첫 행이 명세서와 달라요: question");
  expect(google.count("append", "update", "structure")).toBe(0);
});
