// 원본 단어 전체로 보기를 확인한다. 원본은 저장소에 없으므로 파일이 있을 때만 실행한다.
// 단어 내용은 이 파일에도, 실패 메시지에도 넣지 않는다.
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import type { Word } from "@/lib/words/rules";
import { readSource } from "@/lib/words/source";
import { createPool, isTypeable, letters, makeOptions, sensesOf } from "./pool";
import { createRandom } from "./random";

const FILE = "data/2026_업무현황_시트.html";

describe.skipIf(!existsSync(FILE))("원본 단어 전체", () => {
  const load = (): Word[] =>
    readSource(readFileSync(FILE, "utf8")).map((word) => ({
      ...word, memo: "", archived: false, updated_at: "",
    }));

  test("쓰기로 낼 수 있는 단어는 4,997개다", () => {
    expect(load().filter(isTypeable)).toHaveLength(4997);
  });

  test("보기는 늘 4개이고, 정답은 하나이며, 뜻과 철자가 겹치지 않는다", () => {
    // 단어가 하나뿐인 내 단어장도 함께 본다.
    const words: Word[] = [
      ...load(),
      {
        word_id: "D-00-001", book: "D", day: 0, no: 1, topic: "", word: "zzfake", pos: "",
        meaning: "지어낸 뜻", memo: "", archived: false, updated_at: "",
      },
    ];
    const pool = createPool(words);
    const senses = new Map(words.map(({ word_id, meaning }) => [word_id, sensesOf(meaning)]));
    const problems = { short: 0, answer: 0, meaning: 0, spelling: 0 };
    for (const seed of [1, 2, 3, 4, 5]) {
      const random = createRandom(seed);
      for (const word of words) {
        const options = makeOptions(pool, word, random);
        if (options.length !== 4) problems.short += 1;
        if (options.filter(({ word_id }) => word_id === word.word_id).length !== 1) problems.answer += 1;
        const all = options.flatMap(({ word_id }) => [...senses.get(word_id)!]);
        if (new Set(all).size !== all.length) problems.meaning += 1;
        const names = options.map((each) => letters(each.word));
        if (new Set(names).size !== names.length) problems.spelling += 1;
      }
    }
    expect(problems).toEqual({ short: 0, answer: 0, meaning: 0, spelling: 0 });
  });
});
