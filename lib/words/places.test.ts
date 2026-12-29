// 단어는 지어낸 것이거나 명세서에 있는 것이다.
import { describe, expect, test } from "vitest";
import { sensesOf } from "./compare";
import { foldWords, otherMeanings, placesOf, seenAt, seenIn } from "./places";
import type { Word } from "./rules";

const word = (word_id: string, text: string, meaning: string, changes: Partial<Word> = {}): Word => {
  const [book, day, no] = word_id.split("-");
  return {
    word_id, book: book as Word["book"], day: Number(day), no: Number(no), topic: "", word: text,
    pos: "명사", meaning, memo: "", archived: false, updated_at: "", ...changes,
  };
};
const idsOf = (words: readonly Word[]) =>
  words.map((each) => placesOf(each).map(({ book, day, no }) => `${book}${day}-${no}`).join("+"));

describe("같은 단어 합치기", () => {
  test("비밀과외가 없으면 같은 배열이고, 다른 책끼리는 합치지 않는다", () => {
    const words = [word("A-01-001", "resume", "이력서"), word("A-06-017", "resume", "재개하다"), word("B-01-001", "resume", "이력서")];
    expect(foldWords(words)).toBe(words);
  });

  test("철자가 같은 단어에 붙이고, 없으면 새 단어로 둔다", () => {
    const words = [
      word("A-01-001", "fakeword", "가짜"), word("B-02-003", "be fake for", "가짜이다"),
      word("D-00-001", "mine", "내 것"),
      word("E-01-001", "FakeWord", "거짓"), word("E-01-002", "newword", "새것"),
      word("E-01-026", "be fake for (이유)", "~로 가짜이다"), word("E-02-001", "mine", "광산"),
      word("E-03-001", "newword", "새로운 것"),
    ];
    const folded = foldWords(words);
    expect(idsOf(folded)).toEqual(["A1-1+E1-1", "B2-3+E1-26", "D0-1+E2-1", "E1-2+E3-1"]);
    // 번호와 뜻은 원래 단어의 것이다. 그래서 푼 기록이 이어진다.
    expect(folded[0]).toMatchObject({ word_id: "A-01-001", meaning: "가짜" });
    expect(words[0].also).toBeUndefined();
  });

  test("띄어쓰기가 다르면 다른 단어다", () => {
    const folded = foldWords([
      word("A-01-001", "fake out", "속이다"), word("A-01-002", "year end", "연말"),
      word("E-01-001", "fakeout", "속임수"), word("E-01-002", "year-end", "연말의"),
    ]);
    expect(idsOf(folded)).toEqual(["A1-1", "A1-2+E1-2", "E1-1"]);
  });

  test("철자가 같은 단어가 여럿이면 뜻이 가장 많이 겹치는 것에, 보관하지 않은 것을 먼저 고른다", () => {
    const resume = word("A-01-001", "resume", "이력서");
    const again = word("A-06-017", "resume", "재개하다, 다시 시작하다");
    const voca = word("E-12-010", "resume", "다시 시작하다, 재개하다");
    expect(idsOf(foldWords([resume, again, voca]))).toEqual(["A1-1", "A6-17+E12-10"]);
    expect(idsOf(foldWords([resume, { ...again, archived: true }, voca]))).toEqual(["A1-1+E12-10", "A6-17"]);
    // 겹치는 뜻이 없으면 앞의 단어다.
    expect(idsOf(foldWords([resume, again, { ...voca, meaning: "가짜" }]))).toEqual(["A1-1+E12-10", "A6-17"]);
  });

  test("시트에서 보관한 비밀과외 줄은 붙이지 않는다", () => {
    const base = word("A-01-001", "fakeword", "가짜");
    const voca = word("E-01-001", "fakeword", "거짓", { archived: true });
    expect(foldWords([base, voca])).toEqual([base]);
    expect(foldWords([voca])).toEqual([voca]);
  });
});

describe("고른 책에서 본 단어", () => {
  const [folded] = foldWords([
    word("A-01-001", "fakeword", "가짜, 거짓", { topic: "채용" }),
    word("E-03-002", "fakeword", "가짜", { pos: "형용사" }), word("E-09-004", "fakeword", "모조품"),
  ]);

  test("뜻과 자리는 그 책의 것이고 번호는 그대로다", () => {
    const seen = seenIn(folded, ["E"]);
    expect(seen).toMatchObject({ word_id: "A-01-001", book: "E", day: 3, no: 2, pos: "형용사", meaning: "가짜", topic: "채용" });
    expect(new Set(idsOf([seen])[0].split("+"))).toEqual(new Set(["A1-1", "E3-2", "E9-4"]));
    expect(seenAt(folded, folded.also![1])).toMatchObject({ day: 9, meaning: "모조품" });
    expect([seenIn(folded, null), seenIn(folded, ["A", "E"]), seenIn(folded, ["B"])].every((each) => each === folded)).toBe(true);
  });

  test("보이는 뜻에 없는 것이 있는 다른 책의 뜻만 함께 보여 준다", () => {
    expect(otherMeanings(folded)).toEqual([{ book: "E", meaning: "모조품" }]);
    expect(otherMeanings(seenIn(folded, ["E"]))).toEqual([{ book: "A", meaning: "가짜, 거짓" }, { book: "E", meaning: "모조품" }]);
    expect(otherMeanings(word("A-01-002", "other", "다른"))).toEqual([]);
  });
});

test.each([
  ["변경[수정]하다", ["변경하다", "수정하다"]],
  ["큰 가짜[거짓] 있는", ["큰가짜있는", "큰거짓있는"]],
  ["가짜[거짓/모조] 물건", ["가짜물건", "거짓물건", "모조물건"]],
  ["가짜[거짓]하다[되다]", ["가짜하다", "거짓하다"]],
  ["~을 가짜/거짓하다", ["~을가짜", "~을가짜/거짓하다", "거짓하다"]],
  ["가짜[거짓], 모조", ["가짜", "거짓", "모조"]],
])("대괄호와 빗금의 뜻을 나눠 비교한다: %s", (meaning, expected) => {
  expect([...sensesOf(meaning)]).toEqual(expect.arrayContaining(expected));
});
