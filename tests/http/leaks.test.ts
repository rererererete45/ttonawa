import { describe, expect, test } from "vitest";
import { sampleLog } from "@/lib/logs/fixture";
import { createLeakFinder } from "./leaks";

// 검사가 눈을 감고 있지 않은지, 일부러 넣어서 본다. 단어는 지어낸 것이거나 명세서에 있는 것이다.
const WORDS = [
  { word: "resume", meaning: "이력서" },
  { word: "eligible", meaning: "자격이 있는, 적격의" },
  { word: "file", meaning: "저장" },
  ...["order", "table", "submit", "status", "notice", "record", "policy"].map((word) => ({
    word, meaning: `가짜 뜻 ${word}`,
  })),
];
const find = createLeakFinder({ words: WORDS, exact: ["Owner.Name@example.com"] });
const scan = (text: string, isText = true) => find(new TextEncoder().encode(text), isText);
const escaped = (text: string) =>
  text.replace(/[^\x20-\x7e]/g, (each) => `\\u${each.charCodeAt(0).toString(16).padStart(4, "0")}`);

describe("일부러 넣으면 찾는다", () => {
  test.each([
    ["단어와 뜻 한 쌍", 'x=[1,"resume","명사","이력서"]', "단어의 뜻"],
    ["\\u로 바뀐 단어와 뜻", escaped('x=[1,"resume","명사","이력서"]'), "단어의 뜻"],
    ["긴 뜻 하나", 'x="자격이 있는, 적격의"', "단어의 뜻"],
    ["영어 단어만 이어진 목록", JSON.stringify(WORDS.map(({ word }) => word)), "단어 목록"],
    ["단어 번호", 'x="A-06-017"', "단어 번호"],
    ["허용 이메일", 'x="owner.name@example.com"', "허용 이메일"],
    ["주소에 들어간 허용 이메일", "?login=owner.name%40example.com", "허용 이메일"],
    ["다른 이메일", 'x="someone@mail.example.org"', "이메일 주소"],
    ["답안 기록", JSON.stringify(sampleLog({ word_id: "D-00-001" })), "답안 기록"],
  ])("%s", (_name, text, kind) => {
    expect(scan(`"use strict";(()=>{${text}})();`)).toContain(kind);
  });

  test("그림이나 글꼴에 적어 넣은 이메일과 단어도 찾는다", () => {
    expect(scan("\x89PNG\0owner.name@example.com", false)).toEqual(["허용 이메일"]);
    expect(scan("wOF2\0resume 이력서", false)).toEqual(["단어의 뜻"]);
  });
});

test("코드와 화면 문구에 있는 흔한 단어는 지나친다", () => {
  expect(scan(`
    const file = order.status; submit(table); e.status="fulfilled";
    "저장했어요." "20문제마다, 시험이 끝날 때 올려요." "예: 명사, 동사, 숙어" "D-00-001"
    @media (min-width:1024px){.table{order:1}} user@localhost log_id:e.log_id
  `)).toEqual([]);
});
