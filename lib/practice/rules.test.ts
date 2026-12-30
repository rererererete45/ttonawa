import { describe, expect, test } from "vitest";
import { parseQuestionId, promptOf, readTerms, sourceOf, writeTerms } from "./rules";
import { guessPos, toNewWord } from "./terms";

test("문제 번호를 읽고 교재에서의 자리를 적는다", () => {
  expect(["P-01-101", "T-20-010", "V-07-003"].map(sourceOf)).toEqual([
    "750+ 1회 101번", "어휘 TEST 20 10번", "비밀과외 Day 7 3번",
  ]);
  expect(sourceOf("가짜_실전-02-131")).toBe("가짜 실전 Day 2 131번");
  for (const id of ["A-01-001", "L1-02-003", "18-02-003", "P-1-101", "P-00-101", "P-01-101 ", "가-01-101", ""]) expect(parseQuestionId(id)).toBeNull();
});

describe("문제의 글을 나눈다", () => {
  test("빈칸의 앞뒤", () => {
    expect(promptOf("The zorp ------- well-known.")).toEqual({ before: "The zorp ", target: null, after: " well-known." });
    expect(promptOf("빈칸이 없다")).toBeNull();
    expect(promptOf("two ------- blanks -------")).toBeNull();
  });

  test("뜻을 묻는 단어의 앞뒤. 다른 낱말 속의 글자는 고르지 않는다", () => {
    const ask = (word: string) => `Zorping is not a Zorp here.\n[Q] The word "${word}" is closest in meaning to`;
    expect(promptOf(ask("zorp"))).toEqual({ before: "Zorping is not a ", target: "Zorp", after: " here." });
    expect(promptOf(ask("blim"))).toBeNull();
  });

  test("독해는 지문과 묻는 말로 나눈다", () => {
    expect(promptOf("The zorp opens.\n\nIt is new.\n[Q] What is the zorp?")).toEqual({
      before: "The zorp opens.\n\nIt is new.", target: null, after: "", ask: "What is the zorp?",
    });
    expect(promptOf("[Q] What is the zorp?")).toBeNull();
  });
});

test("어휘를 시트의 한 칸에 적고 그대로 되읽는다", () => {
  const terms = [
    { text: "have A p.p.", meaning: "A가 ~되게 하다", isKey: true },
    { text: "zorp", meaning: "지어낸 뜻 | 둘째", isKey: false },
  ];
  expect(writeTerms(terms)).toBe("* have A p.p. | A가 ~되게 하다\nzorp | 지어낸 뜻 | 둘째");
  expect(readTerms(writeTerms(terms))).toEqual(terms);
  expect(readTerms("사람이 잘못 적은 줄\n\n zorp|뜻 ")).toEqual([{ text: "zorp", meaning: "뜻", isKey: false }]);
});

test.each([
  ["zorp over", "~을 넘기다", "숙어"], ["zorp", "~을 넘기다, 옮김", "동사"], ["zorply", "빠르게", "부사"],
  ["zorpy", "빠른, 신속한", "형용사"], ["zorp", "~에도 불구하고", "전치사"], ["zorper", "수익(주로 복수)", "명사"],
])("담을 어휘 %s(%s)의 품사는 %s로 짐작한다", (text, meaning, pos) => {
  expect(guessPos({ text, meaning })).toBe(pos);
});

test("담은 단어에는 어디서 나왔는지 적는다", () => {
  expect(toNewWord({ text: "zorp", meaning: "지어냄", isKey: true }, { question_id: "T-03-004" })).toEqual({
    word: "zorp", pos: "명사", meaning: "지어냄", topic: "실전 문제", memo: "어휘 TEST 3 4번의 해설",
  });
});
