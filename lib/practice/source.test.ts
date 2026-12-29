// 문장과 단어는 지어낸 것이다. 실제 파일은 저장소에 없으므로 있을 때만 맨 아래에서 확인한다.
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { toXlsx } from "@/lib/words/fake-xlsx";
import { SourceError } from "@/lib/words/source";
import { KINDS, partOf, promptOf, type SetCode } from "./rules";
import { SLOTS } from "./slots";
import { BOOKS, mendSpacing, mendWords, pickFiles, readQuestions, repairTerm } from "./source";

type Row = (string | number | null)[];
const OPTIONS = ["(A)", "(B)", "(C)", "(D)"];
const small = BOOKS.map((book) => ({ ...book, count: 1 }));
/** 유형이 정해져 있는 실제 번호를 쓴다. */
const PART7 = [...SLOTS].find(([, { kind }]) => kind === "part7")![0];
const [, test7, no7] = PART7.split("-").map(Number);

function sheets(): Record<SetCode, Record<string, Row[]>> {
  const options = ["blim", "blam", "blom", "blum"];
  const terms = (unit: string): Row[] => [[unit, "문항", "표현/어휘", "뜻", "구분"]];
  return {
    P: {
      Part5_문제_450: [
        ["회차", "문항", "문제", ...OPTIONS, "정답", "정답 어휘", "해석", "해설"],
        ["1회", 101, "The  zorp ----- a campaign.", ...options, "(B)", "blam", "지어낸 해석", "지어낸 해설"],
      ],
      해설지_주요어휘_전체: [
        ...terms("회차"),
        ["1회", 101, "campa ign", "캠페인", null], ["1회", 101, "zorp (", "낡은) 뜻", null],
        ["1회", 101, "zorp", "(낡은) 뜻", "정답 관련"], ["1회", 101, "a = b", "버릴 줄", null],
      ],
    },
    T: {
      "실전_TEST_200": [
        ["TEST", "문항", "문제", ...OPTIONS, "정답", "정답 어휘", "해석", "핵심 해설"],
        [`TEST ${test7}`, no7, 'A zorp plan.\n[Q] The word "zorp" is closest in meaning to', ...options, "(A)", "blim", "", ""],
      ],
      해설지_주요어휘_전체: terms("TEST"),
    },
    V: {
      "기출_변형문제_90": [
        ["Day", "문항", "문제", ...OPTIONS, "정답", "정답 어휘"],
        ["Day 01", 1, "They ------- well.", ...options, "(D)", "blum"],
      ],
    },
  };
}
const read = (all = sheets()) =>
  readQuestions({ P: toXlsx(all.P), T: toXlsx(all.T), V: toXlsx(all.V) }, small);
const issuesOf = (change: (all: ReturnType<typeof sheets>) => void): readonly string[] => {
  const all = sheets();
  change(all);
  try {
    read(all);
  } catch (error) {
    if (error instanceof SourceError) return error.issues;
    throw error;
  }
  return [];
};

test("세 파일을 정해 둔 Day와 유형의 문제로 읽는다", () => {
  const questions = read();
  expect(questions.map(({ question_id }) => question_id).sort()).toEqual(["P-01-101", PART7, "V-01-001"]);
  const byId = new Map(questions.map((each) => [each.question_id, each]));
  expect(byId.get("P-01-101")).toEqual({
    question_id: "P-01-101", ...SLOTS.get("P-01-101"), text: "The zorp ------- a campaign.",
    options: ["blim", "blam", "blom", "blum"], answer: 1, ko: "지어낸 해석", note: "지어낸 해설",
    terms: [{ text: "campaign", meaning: "캠페인", isKey: false }, { text: "zorp", meaning: "(낡은) 뜻", isKey: true }],
    archived: false,
  });
  expect(byId.get(PART7)).toMatchObject({ kind: "part7", terms: [] });
  expect(byId.get("V-01-001")).toMatchObject({ day: 1, answer: 3, ko: "", note: "" });
});

test("모양이 다르면 문제를 모두 알리고, 문장은 적지 않는다", () => {
  const issues = issuesOf(({ P, T, V }) => {
    P.Part5_문제_450[1][7] = "(A)";
    T.실전_TEST_200[1][2] = "The zorp ------- a plan.";
    V.기출_변형문제_90[1][4] = "blim";
  });
  expect(issues).toEqual([
    "Part5_문제_450 2행: 정답과 정답 어휘가 다릅니다.", "Part5_문제_450: 1문제여야 하는데 0문제입니다.",
    "실전_TEST_200 2행: 유형이 문제와 다릅니다.", "실전_TEST_200: 1문제여야 하는데 0문제입니다.",
    "기출_변형문제_90 2행: 보기가 비었거나 겹칩니다.", "기출_변형문제_90: 1문제여야 하는데 0문제입니다.",
  ]);
  expect(issues.join()).not.toContain("zorp");
  expect(issuesOf(({ P }) => void (P.Part5_문제_450[1][1] = 99))[0]).toBe("Part5_문제_450 2행: Day를 정하지 않은 번호입니다.");
  expect(issuesOf(({ V }) => void (V.기출_변형문제_90[0][2] = "질문"))).toEqual(["기출_변형문제_90: 첫 행에 문제 열이 없습니다."]);
  expect(issuesOf(({ T }) => void delete T.해설지_주요어휘_전체)).toEqual(["해설지_주요어휘_전체 시트가 없습니다."]);
});

test("파일 이름이 조금 달라도 안에 든 시트로 찾고, 여럿이면 정해 둔 이름의 것을 쓴다", () => {
  const all = sheets();
  const [P, T, V] = [all.P, all.T, all.V].map((each) => toXlsx(each));
  const files = [
    { name: "문제 750+ (1).xlsx", content: P }, { name: "다른 표.xlsx", content: toXlsx({ 표: [["가"]] }) },
    { name: "TEST.xlsx", content: T }, { name: "비밀과외.xlsx", content: V },
  ];
  expect(pickFiles(files)).toEqual({ P, T, V });
  const copy = toXlsx({ ...all.V, 표: [["사본"]] });
  // 맥에서 옮긴 한글 파일 이름은 자모가 풀려 있을 수 있다.
  expect(pickFiles([...files, { name: BOOKS[2].file.normalize("NFD"), content: copy }]).V).toBe(copy);
  expect(() => pickFiles([...files.slice(2), { name: "사본.xlsx", content: copy }])).toThrow(
    /Part5_문제_450 시트가 든 엑셀 파일이 없습니다[^]*기출_변형문제_90 시트가 든 엑셀 파일이 2개입니다/,
  );
});

test.each([
  ["zorp A for B: B", "대신 A를 넘기다", ["zorp A for B", "B대신 A를 넘기다"]],
  ["zorp (blim) (A", "를 넘기다", ["zorp (blim)", "(A를 넘기다"]],
  ["zorp 30", "분 동안", ["zorp", "30분 동안"]],
  ["zorp:", "A 를 넘기다", ["zorp", "A를 넘기다"]],
  ["zorp", "낡은 것", ["zorp", "낡은 것"]],
])("PDF에서 잘못 잘린 어휘를 되돌린다: %s", (text, meaning, [front, back]) => {
  expect(repairTerm(text, meaning)).toEqual({ text: front, meaning: back });
});

test("줄이 바뀌며 갈라진 낱말만 붙인다", () => {
  expect(mendWords("campa ign", "the campaign is")).toBe("campaign");
  expect(mendWords("turn out", "the turnout, turn out")).toBe("turn out");
  const texts = ["빈칸에 필 요한데 맞다", "빈칸에 필요한데 맞다", "이 문장은 맞다", "그 문장은 이문장이다"];
  expect(mendSpacing(texts)).toEqual(["빈칸에 필요한데 맞다", ...texts.slice(1)]);
});

describe("Day와 유형의 표", () => {
  const slots = [...SLOTS.values()];
  const inDay = (day: number) => slots.filter((slot) => slot.day === day);

  test("740문제가 30일에 24~25문제씩 있고, 날마다 유형이 고르게 섞인다", () => {
    expect(SLOTS.size).toBe(740);
    for (let day = 1; day <= 30; day += 1) {
      const mine = inDay(day);
      const count = (kind: string) => mine.filter((slot) => slot.kind === kind).length;
      expect([24, 25]).toContain(mine.length);
      expect(mine.map(({ no }) => no)).toEqual(mine.map((_, index) => index + 1));
      expect([11, 12]).toContain(count("vocab"));
      expect([4, 5]).toContain(count("pos"));
      expect([3, 4]).toContain(count("link"));
      expect(count("verb")).toBeGreaterThan(0);
      expect(count("pronoun")).toBeGreaterThan(0);
      // 실제 시험처럼 Part 5, 6, 7 순서다.
      const parts = mine.map(({ kind }) => partOf(kind));
      expect(parts).toEqual([...parts].sort());
    }
  });
});

const files = BOOKS.map(({ file }) => `data/${file}`);
describe.skipIf(!files.every(existsSync))("실제 문제 전체", () => {
  test("740문제를 모두 읽고, 풀 수 없는 문제가 없다", () => {
    const questions = readQuestions(
      Object.fromEntries(BOOKS.map(({ set, file }) => [set, readFileSync(`data/${file}`)])) as Record<SetCode, Buffer>,
    );
    expect(questions).toHaveLength(740);
    expect(KINDS.map((kind) => questions.filter((each) => each.kind === kind).length)).toEqual([351, 143, 58, 44, 104, 20, 20]);
    expect(questions.filter(({ text }) => !promptOf(text))).toHaveLength(0);
    // 해설이 없는 것은 비밀과외 90문제와 원본에 빠진 2문제다.
    expect(questions.filter(({ note }) => note === "")).toHaveLength(92);
    expect(questions.flatMap(({ terms }) => terms).length).toBeGreaterThan(4000);
  });
});
