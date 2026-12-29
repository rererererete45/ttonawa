// 단어는 지어낸 것이다. 실제 파일은 저장소에 없으므로 all-words.test.ts에서 있을 때만 확인한다.
import { describe, expect, test } from "vitest";
import { toXlsx } from "./fake-xlsx";
import { SourceError } from "./source";
import { readVoca } from "./voca-source";
import { readSheet, XlsxError } from "./xlsx";

type Row = (string | number | null)[];
const VOCA = "기출보카_750";
const PHRASES = "기출_Collocation_150";
const dayOf = (day: number) => `Day ${String(day).padStart(2, "0")}`;

function fakeVoca(): Record<string, Row[]> {
  const rows = (perDay: number, make: (day: number, no: number) => Row): Row[] =>
    Array.from({ length: 30 }, (_, day) => Array.from({ length: perDay }, (_, no) => make(day + 1, no + 1))).flat();
  return {
    요약: [["안 읽는 시트"]],
    [VOCA]: [
      ["일련번호", "Day", "번호", "단어", "품사", "뜻", "백지테스트", "암기 상태"],
      ...rows(25, (day, no): Row => [1, dayOf(day), no, `fake${day}x${no}`, "명.", `가짜 뜻 ${day}-${no}`, null, "미학습"]),
    ],
    [PHRASES]: [
      ["일련번호", "Day", "번호", "Collocation", "뜻", "백지테스트", "암기 상태"],
      ...rows(5, (day, no): Row => [1, dayOf(day), no, `fake phrase ${day}x${no}`, `가짜 표현 ${day}-${no}`, null, "미학습"]),
    ],
  };
}
const issuesOf = (sheets: Record<string, Row[]>): readonly string[] => {
  try {
    readVoca(toXlsx(sheets));
  } catch (error) {
    if (error instanceof SourceError) return error.issues;
    throw error;
  }
  return [];
};

describe("엑셀 읽기", () => {
  test.each(["inline", "shared"] as const)("칸의 자리, 특수 문자, 줄바꿈, 빈칸을 그대로 읽는다: %s", (strings) => {
    const file = toXlsx({ 첫째: [["가"]], "둘째 & 셋째": [["a", null, "<b> & \"c\"", 3], [null, "한\n글"]] }, strings);
    const rows = readSheet(file, "둘째 & 셋째");
    expect(rows.slice(0, 2)).toEqual([["a", "", "<b> & \"c\"", "3"], ["", "한\n글"]]);
    expect(rows.slice(2)).toEqual([[]]);
    expect(readSheet(file, "첫째")[0]).toEqual(["가"]);
  });

  test("엑셀이 아니거나 시트가 없으면 이유를 알린다", () => {
    expect(() => readSheet(Buffer.from("PK 엑셀이 아닌 파일입니다. 조금 길게 적는다."), "첫째")).toThrow(XlsxError);
    expect(() => readSheet(Buffer.alloc(0), "첫째")).toThrow(XlsxError);
    expect(() => readSheet(toXlsx({ 첫째: [] }), "둘째")).toThrow("둘째 시트가 없습니다.");
  });
});

describe("비밀과외 VOCA", () => {
  test("Day마다 단어 25개와 그 뒤에 Collocation 5개를 E책으로 읽는다", () => {
    const words = readVoca(toXlsx(fakeVoca()));
    expect(words).toHaveLength(900);
    expect(new Set(words.map(({ word_id }) => word_id)).size).toBe(900);
    expect(words[0]).toEqual({
      word_id: "E-01-001", book: "E", day: 1, no: 1, topic: "", word: "fake1x1", pos: "명사", meaning: "가짜 뜻 1-1",
    });
    expect(words[25]).toMatchObject({ word_id: "E-01-026", word: "fake phrase 1x1", pos: "숙어" });
    expect(words.at(-1)).toMatchObject({ word_id: "E-30-030", word: "fake phrase 30x5" });
  });

  test("품사와 뜻을 단어장의 표기로 바꾼다", () => {
    const sheets = fakeVoca();
    sheets[VOCA][1].splice(3, 3, " fake  word ", "동.\n명.", "옮기다 / 바꾸다\n응답/대응, 가짜[거짓]");
    sheets[VOCA][2].splice(4, 2, "phr.", "가짜".normalize("NFD"));
    const [first, second] = readVoca(toXlsx(sheets));
    expect(first).toMatchObject({ word: "fake word", pos: "동사, 명사", meaning: "옮기다, 바꾸다; 응답/대응, 가짜[거짓]" });
    expect(second).toMatchObject({ pos: "숙어", meaning: "가짜" });
  });

  test("모양이 다르면 문제를 모두 알리고, 단어 내용은 적지 않는다", () => {
    const sheets = fakeVoca();
    sheets[VOCA][1][4] = "감.";
    sheets[VOCA][2][5] = " ";
    sheets[VOCA][3][2] = 26;
    sheets[VOCA][4][2] = 5;
    sheets[PHRASES].pop();
    const issues = issuesOf(sheets);
    expect(issues).toEqual([
      `${VOCA} 2행: 모르는 품사입니다.`,
      `${VOCA} 3행: 단어나 뜻이 비었습니다.`,
      `${VOCA} 4행: Day나 번호가 다릅니다.`,
      `${VOCA} 6행: Day와 번호가 겹칩니다.`,
      // 3번은 번호가 달라서, 4번은 5번으로 적혀서 빠졌다.
      `${VOCA}: 750개여야 하는데 748개입니다.`,
      `${PHRASES}: 150개여야 하는데 149개입니다.`,
    ]);
    expect(issues.join()).not.toContain("fake");
  });

  test("열이나 시트가 없으면 멈춘다", () => {
    const sheets = fakeVoca();
    sheets[VOCA][0][5] = "의미";
    expect(issuesOf(sheets)).toEqual([`${VOCA}: 첫 행에 뜻 열이 없습니다.`]);
    delete sheets[PHRASES];
    expect(issuesOf(sheets)).toEqual([`${PHRASES} 시트가 없습니다.`]);
  });
});
