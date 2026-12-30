import { describe, expect, test } from "vitest";
import { createPool } from "@/lib/quiz/pool";
import { createRandom } from "@/lib/quiz/random";
import {
  choose, giveUp, goOn, NO_COACH, NONE, optionText, reveal, startSession, type Coach, type QuestionType, type Session,
} from "@/lib/quiz/session";
import { createJapaneseCourse, isSameInKorean } from "./course";
import { KANJI, sampleWord, WORDS } from "./fixture";
import { createReadingSource, misreadings, soundalikes } from "./readings";
import { isKana } from "./rules";

const course = createJapaneseCourse(WORDS, KANJI);
const source = createReadingSource(WORDS, KANJI);
const find = (text: string) => WORDS.find(({ word }) => word === text)!;
const seeds = Array.from({ length: 60 }, (_, index) => index + 1);
const all = (word: string, count = 3) => new Set(seeds.flatMap((seed) => misreadings(find(word), count, source, createRandom(seed))));

describe("틀린 읽기", () => {
  test("소리를 하나만 바꾼다", () => {
    expect(soundalikes("しょ", true)).toEqual(["じょ", "しょう", "しゅ"]);
    expect(soundalikes("せい", true)).toEqual(["ぜい", "せ"]);
    expect(soundalikes("けっ", false)).toEqual(["げっ", "けつ", "けく"]);
    // がつ를 がつう로 늘이면 말이 되지 않는다.
    expect(soundalikes("がつ", true)).toEqual(["かつ"]);
  });
  test("맞는 읽기와 다른 올바른 읽기는 넣지 않고, 언제나 수를 채운다", () => {
    const word = { ...find("天才"), ja: { ...find("天才").ja!, also: ["てんざい"] } };
    for (const seed of seeds) {
      const wrong = misreadings(word, 4, source, createRandom(seed));
      expect(new Set(wrong).size).toBe(4);
      expect(wrong.every(isKana)).toBe(true);
      expect(wrong).not.toContain("てんさい");
      expect(wrong).not.toContain("てんざい");
    }
  });
  test("한국어 음이 같은 한자와 모양이 닮은 한자의 읽기가 섞여 나온다", () => {
    // 川도 천이라 せん으로, 夫와 닮아 ふ로 헷갈린다.
    expect(all("天才")).toContain("せんさい");
    expect(all("天地")).toContain("てんじ");
  });
  test("훈독은 틀이 같은 다른 낱말의 읽기를 쓴다", () => {
    expect([...all("赤い")].sort()).toEqual(["あおい", "くろい", "しろい"]);
  });
  test("전에 잘못 고른 읽기를 다시 넣는다", () => {
    for (const seed of seeds) expect(misreadings(find("火山"), 3, source, createRandom(seed), ["ひざん"])).toContain("ひざん");
  });
});

describe("문제의 유형", () => {
  const EXTRAS = { hear: true, type: true, recall: true };
  const NEW: Coach = { ...NO_COACH, stageOf: () => "new" };
  const start = (seed: number, coach = NO_COACH, chosen = WORDS) =>
    startSession(WORDS, chosen, seed, { order: "given", course, coach, extras: EXTRAS });
  const right = ({ question: q }: Session) =>
    q!.isTrap ? NONE : q!.options.findIndex(({ word_id }) => word_id === q!.word.word_id);

  test("처음 보는 낱말은 언제나 읽기부터 묻는다", () => {
    for (const seed of seeds) expect(start(seed, NEW).question).toMatchObject({ type: "ja_read", isNew: true });
  });

  test("정답은 보기에 하나뿐이고, 없는 문제에는 없다", () => {
    for (const seed of seeds) {
      for (const word of WORDS) {
        const { type, options, isTrap } = start(seed, NO_COACH, [word]).question!;
        const texts = options.map((option) => optionText(type, option));
        expect(new Set(texts).size).toBe(4);
        expect(texts.filter((text) => text === optionText(type, word))).toHaveLength(isTrap ? 0 : 1);
        expect(type).not.toBe("type");
      }
    }
  });

  test("뜻이 한자음 그대로인 낱말은 뜻을 묻지 않는다", () => {
    const kanji = new Map(KANJI.map((each) => [each.kanji, each]));
    expect(["天才", "料理", "天地", "山"].map((word) => isSameInKorean(find(word), kanji))).toEqual([true, true, false, false]);
    const types = (word: string) => new Set(seeds.map((seed) => start(seed, NO_COACH, [find(word)]).question!.type));
    expect(types("天才")).not.toContain("ja2ko");
    expect(types("天地")).toContain("ja2ko");
  });

  test("소리로 물을 때 소리가 같은 낱말은 보기에 넣지 않는다", () => {
    const same = sampleWord(20, "皮[かわ]", "가죽", "皮");
    const words = [...WORDS, same];
    const both = createJapaneseCourse(words, KANJI);
    const pool = createPool(words);
    const ids = (type: QuestionType) => seeds.flatMap((seed) => both.options(pool, find("川"), type, createRandom(seed), NO_COACH).map(({ word_id }) => word_id));
    expect(ids("ja_hear")).not.toContain(same.word_id);
    expect(ids("ja_write")).toContain(same.word_id);
  });

  test("읽기를 틀리면 다른 모양으로 한 번 본 뒤 읽기를 다시 묻는다", () => {
    let session = start(3, NEW);
    const id = session.question!.word.word_id;
    const seen: QuestionType[] = [];
    session = goOn(giveUp(session, 3000));
    while (session.phase !== "done") {
      if (session.question!.word.word_id === id) seen.push(session.question!.type);
      session = goOn(choose(reveal(session, 1000), right(session), 2500));
    }
    expect(seen).toHaveLength(2);
    expect(seen[0]).not.toBe("ja_read");
    expect(seen[1]).toBe("ja_read");
  });

  test("오늘 읽기를 아직 못 맞힌 낱말은 확인할 때 읽기부터 묻는다", () => {
    const coach = (unread: boolean): Coach => ({ ...NO_COACH, checking: () => "ja_read", unread: () => unread });
    for (const seed of seeds) {
      expect(start(seed, coach(true)).question!.type).toBe("ja_read");
      expect(start(seed, coach(false)).question!.type).not.toBe("ja_read");
    }
  });
});

describe("가나로만 쓰는 단어", () => {
  const plain = ["ペン", "ノート", "カメラ", "きっと", "ずっと", "もっと"].map((text, index) =>
    sampleWord(index + 1, text, `뜻 ${index}`, "", { day: 95 }));
  const words = [...WORDS, ...plain];
  const mixed = createJapaneseCourse(words, KANJI);
  const typesOf = (coach: Coach) => new Set(seeds.map((seed) =>
    startSession(words, plain, seed, { order: "given", course: mixed, coach, extras: { hear: false, type: false, recall: true } }).question!.type));

  test("읽기와 한자를 묻지 않고, 처음에는 뜻부터 묻는다", () => {
    expect(typesOf({ ...NO_COACH, stageOf: () => "new" })).toEqual(new Set(["ja2ko"]));
    expect(typesOf(NO_COACH)).toEqual(new Set(["ja2ko", "ko2ja"]));
    expect(typesOf({ ...NO_COACH, checking: () => "ja2ko", unread: () => true })).toEqual(new Set(["ko2ja"]));
  });

  test("보기도 가나로만 쓰는 단어다", () => {
    for (const seed of seeds) {
      const { options } = startSession(words, plain, seed, {
        order: "given", course: mixed, coach: { ...NO_COACH, checking: () => "ja2ko" }, extras: { hear: false, type: false, recall: true },
      }).question!;
      expect(options.every(({ word }) => isKana(word))).toBe(true);
    }
  });
});
