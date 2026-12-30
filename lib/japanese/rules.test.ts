import { describe, expect, test } from "vitest";
import { counterpart, languageOfId, languageOfPath } from "@/lib/languages";
import { KANJI, WORDS } from "./fixture";
import { hanjaReading, isKana, kanjiIn, parseRuby, readingOf } from "./rules";

describe("글자마다의 읽기", () => {
  test.each([
    ["火[か]山[ざん]", "火山", "かざん", 2],
    ["天[あま]の川[がわ]", "天の川", "あまのがわ", 3],
    ["赤[あか]い", "赤い", "あかい", 2],
    ["今日[きょう]", "今日", "きょう", 1],
    ["お茶[ちゃ]", "お茶", "おちゃ", 2],
    ["時[とき]々[どき]", "時々", "ときどき", 2],
  ])("%s", (ruby, word, reading, count) => {
    const segments = parseRuby(ruby)!;
    expect([segments.map(({ text }) => text).join(""), readingOf(segments), segments.length]).toEqual([word, reading, count]);
  });
  test.each(["火山[かざん", "火[か]山", "火[화]", "あか[あか]", "[か]火", "火[]"])("%s은 잘못 적은 것이다", (ruby) =>
    expect(parseRuby(ruby)).toBeNull());
  test("가나만인지 가린다", () => expect([isKana("コーヒー"), isKana("赤い"), isKana("")]).toEqual([true, false, false]));
});

test("한자어를 한국어 음으로 읽는다. 첫머리의 ㄹ과 ㄴ은 바꾼다", () => {
  const eum = (each: string) => ({ ...Object.fromEntries(KANJI.map(({ kanji, eum: sound }) => [kanji, sound])), 女: "녀", 子: "자", 老: "로" })[each];
  expect(["料理", "天才", "理料", "女子", "老子"].map((word) => hanjaReading(word, eum))).toEqual(["요리", "천재", "이료", "여자", "노자"]);
  // 가나가 섞였거나, 한 글자이거나, 모르는 한자가 들었으면 읽지 않는다.
  expect(["赤い", "山", "火山"].map((word) => hanjaReading(word, eum))).toEqual([null, null, null]);
  expect(kanjiIn("天の川と天")).toEqual(["天", "川"]);
});

test("번호와 주소로 언어를 가른다", () => {
  expect(WORDS.every(({ word_id }) => languageOfId(word_id) === "ja")).toBe(true);
  expect(["A-01-001", "P-01-101", "18-02-003"].map(languageOfId)).toEqual(["en", "en", "en"]);
  expect(["/ja", "/ja/quiz", "/", "/japan", "/quiz"].map(languageOfPath)).toEqual(["ja", "ja", "en", "en", "en"]);
  expect(["/words/A-01-001", "/stats", "/quiz", "/quiz/practice", "/listen", "/"].map((path) => counterpart(path, "ja")))
    .toEqual(["/ja/words", "/ja/stats", "/ja/quiz", "/ja", "/ja", "/ja"]);
  expect(["/ja/words/x", "/ja/settings", "/ja"].map((path) => counterpart(path, "en"))).toEqual(["/words", "/settings", "/"]);
});
