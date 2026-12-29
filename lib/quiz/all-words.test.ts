// 원본 단어 전체로 보기를 확인한다. 원본은 저장소에 없으므로 파일이 있을 때만 실행한다.
// 단어 내용은 이 파일에도, 실패 메시지에도 넣지 않는다.
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { foldWords, placesOf } from "@/lib/words/places";
import type { Word } from "@/lib/words/rules";
import { readSource } from "@/lib/words/source";
import { readVoca, VOCA_FILE } from "@/lib/words/voca-source";
import { letters, sensesOf } from "@/lib/words/compare";
import { createPool, isTypeable, makeOptions } from "./pool";
import { createRandom } from "./random";
import { wordsInRange } from "./setup";

const FILE = "data/2026_업무현황_시트.html";
const VOCA = `data/${VOCA_FILE}`;

const full = (word: ReturnType<typeof readSource>[number]): Word => ({ ...word, memo: "", archived: false, updated_at: "" });
const load = (): Word[] => readSource(readFileSync(FILE, "utf8")).map(full);
const loadVoca = (): Word[] => readVoca(readFileSync(VOCA)).map(full);
const allSenses = (word: Word) => new Set(placesOf(word).flatMap(({ meaning }) => [...sensesOf(meaning)]));

/** asked의 단어마다 보기를 다섯 번씩 만들어, 정답이 하나인지 본다. */
function problemsOf(words: readonly Word[], asked: readonly Word[]) {
  const pool = createPool(words, asked);
  const senses = new Map(words.map((word) => [word.word_id, allSenses(word)]));
  const problems = { short: 0, answer: 0, meaning: 0, spelling: 0 };
  for (const seed of [1, 2, 3, 4, 5]) {
    const random = createRandom(seed);
    for (const word of asked) {
      const options = makeOptions(pool, word, random);
      if (options.length !== 4) problems.short += 1;
      if (options.filter(({ word_id }) => word_id === word.word_id).length !== 1) problems.answer += 1;
      const all = options.flatMap(({ word_id }) => [...senses.get(word_id)!]);
      if (new Set(all).size !== all.length) problems.meaning += 1;
      const names = options.map((each) => letters(each.word));
      if (new Set(names).size !== names.length) problems.spelling += 1;
    }
  }
  return problems;
}
const NO_PROBLEMS = { short: 0, answer: 0, meaning: 0, spelling: 0 };

describe.skipIf(!existsSync(FILE))("원본 단어 전체", () => {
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
    expect(problemsOf(words, words)).toEqual(NO_PROBLEMS);
  });

  describe.skipIf(!existsSync(VOCA))("비밀과외를 넣은 뒤", () => {
    test("900개 가운데 기존 단어와 같은 것은 합쳐지고, 빠지는 자리는 없다", () => {
      const words = foldWords([...load(), ...loadVoca()]);
      const places = words.flatMap(placesOf).filter(({ book }) => book === "E");
      expect(places).toHaveLength(900);
      expect(new Set(places.map(({ day, no }) => `${day}-${no}`)).size).toBe(900);
      expect(words.filter(({ book }) => book === "E")).toHaveLength(316);
    });

    test("모든 책과 비밀과외만 고른 시험 모두 보기의 정답이 하나다", () => {
      const words = foldWords([...load(), ...loadVoca()]);
      expect(problemsOf(words, words)).toEqual(NO_PROBLEMS);
      const chosen = wordsInRange(words, { books: ["E"], from: 1, to: 30, count: 0 });
      expect(chosen).toHaveLength(897);
      expect(problemsOf(words, chosen)).toEqual(NO_PROBLEMS);
    });
  });
});
