import { describe, expect, test } from "vitest";
import { foldWords } from "@/lib/words/places";
import type { Word } from "@/lib/words/rules";
import { sensesOf } from "@/lib/words/compare";
import { createPool, isTypeable, judgeTyped, looksAlike, makeOptions, makeTrap } from "./pool";
import { createRandom, shuffle } from "./random";
import {
  choose, countFirstTry, giveUp, goOn, gradeOf, missedWords, NO_COACH, NO_EXTRAS, NONE, NONE_TEXT, retryMissed, reveal, setExtras,
  startSession, submitTyped, type Coach, type QuestionType, type Session, type Stage,
} from "./session";
import { DEFAULT_SETUP, parseSetup, wordsInRange } from "./setup";
import { createStopwatch } from "./stopwatch";

// 지어낸 단어와 명세서에 있는 예시만 쓴다.
const word = (word_id: string, text: string, meaning: string, pos = "명사", changes: Partial<Word> = {}): Word => {
  const [book, day, no] = word_id.split("-");
  return {
    word_id, book: book as Word["book"], day: Number(day), no: Number(no), topic: "", word: text,
    pos, meaning, memo: "", archived: false, updated_at: "", ...changes,
  };
};
/** fakea, fakeb처럼 영문자로만 된 가짜 단어 */
const fakes = (count: number, book = "A", day = 1, pos = "명사") =>
  Array.from({ length: count }, (_, index) => {
    const name = `${book}${day}`.replace(/\d/g, (digit) => "qrstuvwxyz"[Number(digit)]).toLowerCase();
    const no = String(index + 1).padStart(3, "0");
    return word(
      `${book}-${String(day).padStart(2, "0")}-${no}`,
      `fake${name}${String.fromCharCode(97 + Math.floor(index / 26), 97 + (index % 26))}`,
      `가짜 뜻 ${book}${day}${pos}${index}`,
      pos,
    );
  });
const applicant = word("A-01-002", "applicant", "지원자, 신청자");
const candidate = word("A-01-003", "candidate", "후보자, 지원자");

describe("뜻 비교", () => {
  test.each([
    ["지원자, 신청자", ["지원자", "신청자"]],
    ["(정보를) 제공하다, 주다 (공식)", ["제공하다", "주다"]],
    ["제공 하다，주다,", ["제공하다", "주다"]],
    ["가짜 뜻 하나; 가짜 뜻 둘", ["가짜뜻하나", "가짜뜻둘"]],
    ["(감탄)", ["(감탄)"]],
    ["지원자".normalize("NFD"), ["지원자"]],
  ])("%s", (meaning, expected) => expect([...sensesOf(meaning)]).toEqual(expected));
});

describe("보기", () => {
  const ids = (words: Word[], answer: Word, seed = 1) =>
    makeOptions(createPool(words), answer, createRandom(seed)).map(({ word_id }) => word_id);

  test("같은 Day, 같은 품사가 넉넉하면 거기서만 고른다", () => {
    const near = fakes(8);
    const far = [...fakes(8, "A", 2), ...fakes(8, "A", 1, "동사").map((each, index) => ({ ...each, word_id: `A-01-1${index}0` }))];
    for (let seed = 0; seed < 50; seed += 1) {
      const options = ids([...near, ...far], near[0], seed);
      expect(new Set(options).size).toBe(4);
      expect(options).toContain(near[0].word_id);
      expect(options.every((id) => near.some(({ word_id }) => word_id === id))).toBe(true);
    }
  });

  test("모자라면 다른 Day, 다른 품사, 다른 책 순서로 채운다", () => {
    const answer = word("A-01-001", "answer", "정답");
    const day = word("A-02-001", "otherday", "다른 날");
    const pos = word("A-03-001", "otherpos", "다른 품사", "동사");
    const [book, unused] = [word("B-01-001", "samepos", "다른 책"), word("B-01-002", "verb", "다른 책 동사", "동사")];
    expect(ids([unused, book, pos, day, answer], answer).sort()).toEqual(
      [answer, day, pos, book].map(({ word_id }) => word_id).sort(),
    );
  });

  test("뜻이나 철자가 겹치는 단어와 보관한 단어는 정답과도, 보기끼리도 함께 나오지 않는다", () => {
    const resume = word("A-01-001", "resume", "이력서");
    const words = [
      resume, applicant, candidate,
      word("A-06-017", "resume", "재개하다"),
      word("A-01-004", "hidden", "숨긴 뜻", "명사", { archived: true }),
      word("A-01-005", "cv", "이력서 (영국)"),
      ...fakes(2, "B"),
    ];
    for (let seed = 0; seed < 50; seed += 1) {
      const options = ids(words, resume, seed);
      expect(options).toHaveLength(4);
      for (const id of ["A-06-017", "A-01-004", "A-01-005"]) expect(options).not.toContain(id);
      expect(options.includes("A-01-002") && options.includes("A-01-003")).toBe(false);
    }
  });
});

describe("쓰기 채점", () => {
  const pool = createPool([
    applicant, candidate,
    word("A-01-004", "apply", "지원자", "동사"),
    word("D-00-001", "aspirant", "지원자", ""),
    word("A-01-005", "well-known", "유명한", "형용사"),
  ]);
  test.each([
    ["applicant", "right"],
    [" Applicant ", "right"],
    ["candidate", "other_word"],
    // 품사가 다르면 문제에 보인 품사로 가릴 수 있다.
    ["apply", "wrong"],
    ["aspirant", "other_word"],
    // 오타는 뜻이 같은 단어로 보지 않는다.
    ["aplicant", "wrong"],
    ["candidat", "wrong"],
    ["없는말", "not_english"],
    ["ㅁapplicant", "not_english"],
    ["123", "not_english"],
  ])("%s → %s", (typed, verdict) => expect(judgeTyped(pool, applicant, typed)).toBe(verdict));

  test("띄어쓰기와 하이픈은 보지 않는다", () => {
    expect(judgeTyped(pool, pool.entries.get("A-01-005")!.word, "well known")).toBe("right");
  });

  test.each([
    ["resume", true], ["take off", true], ["well-known", true],
    ["fill out/in", false], ["have a problem (in) -ing", false], ["submit A to B", false],
  ])("쓰기로 내는가: %s", (text, expected) => {
    expect(isTypeable(word("A-01-001", text, "뜻"))).toBe(expected);
  });
});

describe("헷갈리기 쉬운 보기", () => {
  const target = word("A-01-100", "respective", "각각의", "형용사");
  const twin = word("A-09-100", "respectful", "공손한", "형용사");
  const words = [target, twin, ...fakes(8, "A", 1, "형용사")];
  const optionsOf = (all: Word[], confused: string[] = []) =>
    Array.from({ length: 30 }, (_, seed) =>
      makeOptions(createPool(all), target, createRandom(seed), confused).map(({ word_id }) => word_id));

  test("철자가 비슷한 단어를 다른 Day에서도 하나 넣는다", () => {
    for (const options of optionsOf(words)) {
      expect(new Set(options).size).toBe(4);
      expect(options).toContain(twin.word_id);
    }
  });

  test("뜻에 같은 말이 들어 있으면 답이 둘로 보일 수 있어 넣지 않는다", () => {
    const near = { ...twin, meaning: "각각에 맞는" };
    expect(optionsOf([target, near, ...fakes(8, "A", 1, "형용사")]).flat()).not.toContain(near.word_id);
  });

  test("전에 헷갈려 고른 단어는 둘까지 꼭 넣는다", () => {
    const far = [word("B-07-001", "faraway", "먼 뜻 하나", "동사"), word("B-08-001", "farther", "먼 뜻 둘", "동사"), word("B-09-001", "farmost", "먼 뜻 셋", "동사")];
    for (const options of optionsOf([...words, ...far], far.map(({ word_id }) => word_id))) {
      expect(options.filter((id) => id.startsWith("B"))).toHaveLength(2);
    }
  });

  test.each([
    ["respective", "respectful", true], ["affect", "effect", true], ["compliance", "complaint", true],
    ["resume", "resume", false], ["order", "invoice", false], ["cat", "car", false], ["agreement", "agree", false],
  ])("%s와 %s: %s", (a, b, expected) => expect(looksAlike(a, b)).toBe(expected));
});

/** 지금 문제에 맞거나 틀리게 답한다. */
function reply(session: Session, right: boolean, ms = 1000): Session {
  const { word: answer, type, options } = session.question!;
  if (type === "type") return submitTyped(session, right ? answer.word : "zzz", ms);
  return choose(session, options.findIndex((each) => (each.word_id === answer.word_id) === right), ms);
}

describe("진행", () => {
  const words = [...fakes(30), word("A-01-900", "submit A to B", "A를 B에 제출하다", "숙어")];

  test("씨앗이 같으면 시험이 똑같고, 다르면 다르다", () => {
    const play = (seed: number) => {
      let session = startSession(words, words.slice(0, 10), seed);
      for (let turn = 0; session.phase !== "done"; turn += 1) session = goOn(reply(session, turn % 3 !== 0));
      return JSON.stringify(session.answers);
    };
    expect(play(7)).toBe(play(7));
    expect(play(7)).not.toBe(play(8));
  });

  test("틀린 단어는 2~4문제 뒤에 직전과 다른 유형으로 나오고, 맞힌 뒤에도 한참 뒤에 한 번 더 확인한다", () => {
    const [gaps, checks] = [new Set<number>(), new Set<number>()];
    for (let seed = 0; seed < 300; seed += 1) {
      const random = createRandom(seed + 1000);
      const count = [1, 2, 3, 5, 12, words.length][seed % 6];
      let session = startSession(words, words.slice(0, count), seed);
      const asked: string[] = [];
      const lastType = new Map<string, string>();
      const waiting = new Map<string, { at: number; behind: number }>();
      const checking = new Map<string, number>();
      while (session.phase !== "done") {
        const { word: now, type, again, number, needs } = session.question!;
        asked.push(now.word_id);
        expect(number).toBe(asked.length);
        expect(again).toBe(lastType.has(now.word_id));
        expect(type).not.toBe(lastType.get(now.word_id));
        lastType.set(now.word_id, type);
        const missed = waiting.get(now.word_id);
        if (missed) {
          const gap = asked.length - missed.at - 1;
          expect(gap).toBeLessThanOrEqual(4);
          // 끝부분에서만, 남은 문제가 모자란 만큼 빨라진다.
          expect(gap).toBeGreaterThanOrEqual(Math.min(2, missed.behind));
          if (missed.behind >= 4) gaps.add(gap);
          waiting.delete(now.word_id);
        }
        const checked = checking.get(now.word_id);
        if (checked !== undefined) {
          // 바로 다시 나오면 방금 본 답을 옮기는 것이 된다.
          expect(asked.length - checked - 1).toBeGreaterThanOrEqual(3);
          checks.add(asked.length - checked - 1);
          checking.delete(now.word_id);
        }
        const right = random.next() < 0.5;
        const behind = session.queue.length;
        session = reply(session, right);
        if (!right) waiting.set(now.word_id, { at: asked.length, behind });
        else if (needs > 1 && behind >= 3) checking.set(now.word_id, asked.length);
        session = goOn(session);
      }
      expect([waiting.size, checking.size]).toEqual([0, 0]);
      const solved = session.answers.filter(({ correct }) => correct).map(({ word_id }) => word_id);
      expect(new Set(solved).size).toBe(session.total);
      // 마지막 답은 모두 맞힌 것이다.
      const last = new Map(session.answers.map(({ word_id, correct }) => [word_id, correct]));
      expect([...last.values()].every(Boolean)).toBe(true);
    }
    expect([...gaps].sort()).toEqual([2, 3, 4]);
    for (const gap of [6, 7, 8, 9]) expect(checks).toContain(gap);
  });

  test("세 번 틀린 단어는 한 번만 맞혀도 끝낸다", () => {
    let session = startSession(words, words.slice(0, 20), 4);
    const { word_id } = session.question!.word;
    const needs: number[] = [];
    while (session.phase !== "done") {
      const mine = session.question!.word.word_id === word_id;
      if (mine) needs.push(session.question!.needs);
      session = goOn(reply(session, !mine || needs.length > 3));
    }
    expect(needs).toEqual([1, 2, 2, 1]);
  });

  test("처음 보는 단어는 뜻부터 묻고, 쓰기는 켰을 때 익힌 단어에만 낸다", () => {
    const typesOf = (stage: Stage, extras = { hear: true, type: true, recall: false }) => {
      const coach: Coach = { ...NO_COACH, stageOf: () => stage };
      return new Set(Array.from({ length: 80 }, (_, seed) => startSession(words, [words[0]], seed, { coach, extras }).question!.type));
    };
    expect([...typesOf("new")]).toEqual(["en2ko"]);
    expect([...typesOf("learning")].sort()).toEqual(["en2ko", "hear", "ko2en"]);
    expect([...typesOf("known")].sort()).toEqual(["en2ko", "hear", "ko2en", "type"]);
    expect([...typesOf("known", NO_EXTRAS)].sort()).toEqual(["en2ko", "ko2en"]);
  });

  test("듣는 문제는 뜻으로 답을 고르고, 푸는 중에 소리를 끄면 글로 바뀐다", () => {
    const session = firstOf("hear", words[0], words);
    const right = session.question!.options.findIndex(({ word_id }) => word_id === words[0].word_id);
    expect(choose(session, right, 1000).answers[0]).toMatchObject({ q_type: "hear", correct: true, user_answer: words[0].meaning });
    const muted = setExtras(session, NO_EXTRAS);
    expect(muted.question).toEqual({ ...session.question!, type: "en2ko" });
    // 이미 답한 문제의 기록은 바꾸지 않는다.
    expect(setExtras(choose(session, right, 1000), NO_EXTRAS).question!.type).toBe("hear");
  });

  test("이미 답했으면 다시 눌러도 바뀌지 않는다", () => {
    const start = startSession(words, words.slice(0, 5), 3);
    expect(goOn(start)).toBe(start);
    const answered = reply(start, false);
    expect(reply(answered, true)).toBe(answered);
    expect(giveUp(answered, 1)).toBe(answered);
  });

  /** 원하는 유형의 문제가 처음에 나오는 시험 */
  function firstOf(type: QuestionType, target: Word, all: Word[]): Session {
    const coach: Coach = { ...NO_COACH, stageOf: () => "known" };
    for (let seed = 0; ; seed += 1) {
      const session = startSession(all, [target], seed, { coach, extras: { hear: true, type: true, recall: false } });
      if (session.question?.type === type) return session;
    }
  }

  test("뜻이 같은 다른 단어와 한글은 기록하지 않고 다시 받고, 모르겠으면 오답으로 넘어간다", () => {
    const start = firstOf("type", applicant, [applicant, candidate, ...fakes(8, "B")]);
    const other = submitTyped(start, "candidate", 1000);
    expect(other).toMatchObject({ phase: "ask", answers: [], notice: { reason: "other_word", typed: "candidate" } });
    expect(submitTyped(other, "ㅁㅁ", 1000)).toMatchObject({ answers: [], notice: { reason: "not_english" } });
    expect(submitTyped(other, "  ", 1000)).toBe(other);
    expect(submitTyped(other, "applicant", 1000)).toMatchObject({
      phase: "right", notice: null, answers: [{ attempt: 1, correct: true, grade: 3 }],
    });
    expect(giveUp(other, 1000)).toMatchObject({
      phase: "wrong", answers: [{ attempt: 1, correct: false, user_answer: "", grade: 1 }],
    });
  });

  test("고르기에서도 모르겠으면 고른 답 없이 오답으로 남고, 그 단어가 다시 나온다", () => {
    let session = startSession(words, words.slice(0, 10), 3);
    const { word_id } = session.question!.word;
    session = giveUp(session, 800);
    expect(session.phase).toBe("wrong");
    expect(session.answers.at(-1)).toMatchObject({ word_id, attempt: 1, correct: false, user_answer: "", grade: 1 });
    expect(session.queue.map(({ word }) => word.word_id)).toContain(word_id);
  });

  test("틀린 것만 다시는 같은 시험의 다음 시도로 센다", () => {
    let session = startSession(words, words.slice(0, 6), 5);
    const missed: string[] = [];
    while (session.phase !== "done") {
      const first = !session.question!.again;
      const miss = first && missed.length < 2;
      if (miss) missed.push(session.question!.word.word_id);
      session = goOn(reply(session, !miss));
    }
    expect(countFirstTry(session)).toBe(4);
    expect(missedWords(session).map(({ word: each, count }) => [each.word_id, count]).sort()).toEqual(
      missed.map((id) => [id, 1]).sort(),
    );
    const before = session.answers.length;
    session = retryMissed(session);
    expect(session).toMatchObject({ round: 2, total: 6, phase: "ask" });
    while (session.phase !== "done") session = goOn(reply(session, true));
    const later = session.answers.slice(before);
    expect(later.map(({ word_id }) => word_id).sort()).toEqual([...missed].sort());
    for (const { attempt, grade } of later) {
      expect(attempt).toBeGreaterThan(2);
      expect(grade).toBeNull();
    }
    expect(countFirstTry(session)).toBe(4);
    // 이번 차례에 틀린 단어가 없으면 더 풀 것이 없다.
    expect(retryMissed(session)).toBe(session);
  });

  test("보관한 단어는 내지 않고, 낼 단어가 없으면 바로 끝난다", () => {
    const hidden = { ...applicant, archived: true };
    expect(startSession(words, [hidden], 1)).toMatchObject({ phase: "done", total: 0 });
  });
});

describe("맞혔다고 외운 것으로 보지 않는다", () => {
  const RECALL = { ...NO_EXTRAS, recall: true };
  // 뜻에 같은 말이 들면 정답이 없는 보기에 넣지 않으므로 뜻을 모두 다르게 짓는다.
  const MEANINGS = [..."가나다라마바사아자차카타파하거너더러머버서어저처"].map((letter) => `${letter}${letter}말`);
  const many = [...fakes(12), ...fakes(12, "A", 2)].map((each, at) => ({ ...each, meaning: MEANINGS[at] }));
  const NEW: Coach = { ...NO_COACH, stageOf: () => "new" };
  const right = ({ question }: Session) =>
    question!.isTrap ? NONE : question!.options.findIndex(({ word_id }) => word_id === question!.word.word_id);
  /** 떠올리는 데 recalled, 고르는 데까지 모두 total이 걸려 맞힌다. */
  const know = (session: Session, recalled = 1500, total = 3000) => choose(reveal(session, recalled), right(session), total);
  const waits = (session: Session, id: string) => session.queue.findIndex(({ word: { word_id } }) => word_id === id);

  test("떠올렸다고 하기 전에는 보기를 고를 수 없고, 모른다고는 할 수 있다", () => {
    const asked = startSession(many, many, 1, { extras: RECALL });
    expect(asked.recalledMs).toBeNull();
    expect(choose(asked, 0, 1000)).toBe(asked);
    expect(choose(asked, NONE, 1000)).toBe(asked);
    expect(giveUp(asked, 1000).phase).toBe("wrong");
    const shown = reveal(asked, 1200.4);
    expect(shown.recalledMs).toBe(1200);
    expect(reveal(shown, 5000)).toBe(shown);
    expect(choose(shown, right(shown), 2500).phase).toBe("right");
  });

  test("가리기를 끄면 보기가 바로 보이고, 보기에 없다는 답은 받지 않는다", () => {
    const asked = startSession(many, many, 1);
    expect(asked.recalledMs).toBe(0);
    expect(choose(asked, NONE, 1000)).toBe(asked);
    expect(choose(asked, right(asked), 1000).phase).toBe("right");
  });

  test("정답이 보기에 없는 문제가 여섯에 하나쯤 나오고, 처음 보는 단어에는 나오지 않는다", () => {
    const rate = (coach: Coach) => Array.from({ length: 600 }, (_, seed) =>
      startSession(many, [many[0]], seed, { coach, extras: RECALL }).question!).filter(({ isTrap }) => isTrap).length / 600;
    expect(rate(NO_COACH)).toBeGreaterThan(0.12);
    expect(rate(NO_COACH)).toBeLessThan(0.21);
    expect(rate(NEW)).toBe(0);
  });

  test("정답이 없으면 없다고 해야 맞고, 있는데 없다고 하면 틀린다", () => {
    const find = (isTrap: boolean) => {
      for (let seed = 1; seed < 200; seed += 1) {
        const session = startSession(many, many, seed, { extras: RECALL });
        if (session.question!.isTrap === isTrap) return reveal(session, 1000);
      }
      throw new Error("알맞은 문제가 나오지 않았다.");
    };
    expect(find(true).question!.options.map(({ word_id }) => word_id)).not.toContain(find(true).question!.word.word_id);
    expect(choose(find(true), NONE, 2000)).toMatchObject({ phase: "right", answers: [{ user_answer: NONE_TEXT, correct: true }] });
    expect(choose(find(true), 0, 2000).phase).toBe("wrong");
    expect(choose(find(false), NONE, 2000).phase).toBe("wrong");
  });

  test("정답이 없는 보기에는 뜻이 비슷하거나 같은 Day의 단어를 넣지 않고, 모자라면 만들지 않는다", () => {
    const near = [applicant, candidate, word("A-02-101", "applying", "지원하는 일")];
    const pool = createPool([...near, ...fakes(6, "A", 2)]);
    for (let seed = 0; seed < 40; seed += 1) {
      const trap = makeTrap(pool, applicant, createRandom(seed))!;
      expect(new Set(trap.map(({ word_id }) => word_id)).size).toBe(4);
      expect(trap.every(({ day, meaning }) => day === 2 && meaning.startsWith("가짜"))).toBe(true);
    }
    expect(makeTrap(createPool([...near, ...fakes(3, "A", 2)]), applicant, createRandom(1))).toBeNull();
  });

  test("처음 보는 단어를 바로 떠올려 맞히면 한 번에 끝나고, 한참 만에 맞히면 다른 유형으로 한 번 더 나온다", () => {
    const first = startSession(many, many, 1, { order: "given", coach: NEW, extras: RECALL });
    const id = first.question!.word.word_id;
    const instant = know(first);
    expect([instant.answers[0].grade, waits(instant, id)]).toEqual([4, -1]);

    let slow = know(first, 4000, 5500);
    expect(slow.answers[0].grade).toBe(3);
    const gap = waits(slow, id);
    expect(gap).toBeGreaterThanOrEqual(6);
    expect(gap).toBeLessThanOrEqual(9);
    slow = goOn(slow);
    while (slow.question!.word.word_id !== id) slow = goOn(know(slow));
    expect(slow.question).toMatchObject({ type: "ko2en", again: true, isNew: false });
    // 또 겨우 맞혀도 한자리에서 더 붙들지 않는다. 외웠는지는 다음 묶음에서 다시 본다.
    expect(waits(know(slow, 8000, 9500), id)).toBe(-1);
  });

  test("공부하던 단어도 겨우 떠올렸으면 한 번 더 나온다", () => {
    const first = startSession(many, many, 1, { order: "given", extras: RECALL });
    const id = first.question!.word.word_id;
    expect(waits(know(first), id)).toBe(-1);
    expect(waits(know(first, 8000, 9500), id)).toBeGreaterThanOrEqual(6);
  });

  test("오늘 앞에서 본 단어는 확인하는 문제로, 앞에서와 다른 유형으로 낸다", () => {
    for (const last of ["en2ko", "ko2en"] as const) {
      const coach: Coach = { ...NO_COACH, checking: () => last };
      for (let seed = 0; seed < 20; seed += 1) {
        const { question } = startSession(many, many, seed, { coach, extras: RECALL });
        expect(question).toMatchObject({ isCheck: true, again: false, type: last === "en2ko" ? "ko2en" : "en2ko" });
      }
    }
  });
});

test.each([
  ["en2ko", true, 7000, false, 3], ["en2ko", true, 7001, false, 2], ["type", true, 15000, false, 3],
  ["type", true, 15001, false, 2], ["ko2en", true, 8001, false, 2], ["ko2en", false, 100, false, 1],
  // 처음 보자마자 맞히면 이미 알던 단어다. 쓰기는 고르기보다 오래 걸려 이 규칙을 쓰지 않는다.
  ["en2ko", true, 3000, true, 4], ["en2ko", true, 3001, true, 3], ["en2ko", false, 100, true, 1],
  ["en2ko", true, 1000, false, 3], ["type", true, 1000, true, 3],
] as const)("등급 %s %s %dms 처음 %s → %d", (type, correct, ms, isNew, grade) => {
  expect(gradeOf(type, correct, ms, isNew)).toBe(grade);
});

test("가려진 시간은 답한 시간에서 뺀다", () => {
  let now = 100;
  const watch = createStopwatch(() => now);
  watch.restart();
  now += 500;
  watch.pause();
  watch.pause();
  now += 60_000;
  expect(watch.read()).toBe(500);
  watch.resume();
  watch.resume();
  now += 200;
  expect(watch.read()).toBe(700);
  watch.restart();
  expect(watch.read()).toBe(0);
});

describe("범위", () => {
  const days = [1, 2, 3];
  test("저장한 범위를 되살리고, 모양이 다르면 기본값을 쓴다", () => {
    const saved = { books: ["B", "D"], from: 1, to: 3, count: 0 };
    expect(parseSetup(JSON.stringify(saved), days)).toEqual(saved);
    for (const bad of [null, "", "{", "3", '{"books":["A"],"from":3,"to":1,"count":20}', '{"from":1,"to":99,"count":20}']) {
      expect(parseSetup(bad, days)).toEqual(DEFAULT_SETUP);
    }
  });
  test("내 단어장은 Day와 관계없이 들어가고 보관한 단어는 빠진다", () => {
    const words = [
      word("A-01-001", "a", "가"), word("A-02-001", "b", "나"), word("B-01-001", "c", "다"),
      word("D-00-001", "d", "라"), word("A-01-002", "e", "마", "명사", { archived: true }),
    ];
    const range = wordsInRange(words, { books: ["A", "D"], from: 1, to: 1, count: 0 });
    expect(range.map(({ word_id }) => word_id)).toEqual(["A-01-001", "D-00-001"]);
  });
});

test("섞어도 빠지거나 늘지 않는다", () => {
  const items = Array.from({ length: 100 }, (_, index) => index);
  const mixed = shuffle(items, createRandom(1));
  expect(mixed).not.toEqual(items);
  expect(mixed.sort((a, b) => a - b)).toEqual(items);
});

describe("여러 책에 있는 단어", () => {
  const words = foldWords([
    ...fakes(8), word("A-01-020", "fakeextension", "가짜 연장"), word("A-01-021", "fakewiden", "가짜 확대"),
    ...fakes(8, "E", 3), word("E-03-020", "fakeextension", "가짜 확대[증축]"),
    word("E-03-021", "fakeaaa", "가짜 뜻 셋"),
  ]);
  const inVoca = wordsInRange(words, { books: ["E"], from: 3, to: 3, count: 0 });
  const extension = inVoca.find(({ word_id }) => word_id === "A-01-020")!;

  test("비밀과외 범위에는 합친 단어도 그 책의 뜻으로 한 번씩 들어간다", () => {
    expect(inVoca).toHaveLength(10);
    expect(extension).toMatchObject({ book: "E", meaning: "가짜 확대[증축]" });
    // 두 책을 함께 골라도 겹치지 않는다. 앞의 책의 뜻으로 낸다.
    const both = wordsInRange(words, { books: ["A", "E"], from: 1, to: 30, count: 0 });
    expect(both).toHaveLength(words.length);
    expect(both.find(({ word_id }) => word_id === "A-01-020")).toMatchObject({ book: "A", meaning: "가짜 연장" });
  });

  test("보기는 같은 책의 같은 Day에서 고르고, 다른 책의 뜻과도 겹치지 않는다", () => {
    const pool = createPool(words, inVoca);
    for (let seed = 0; seed < 50; seed += 1) {
      const options = makeOptions(pool, extension, createRandom(seed));
      expect(options).toHaveLength(4);
      expect(options.every(({ book, day }) => book === "E" && day === 3)).toBe(true);
      expect(options.find(({ word_id }) => word_id === "A-01-020")!.meaning).toBe("가짜 확대[증축]");
      const base = makeOptions(createPool(words), words.find(({ word_id }) => word_id === "A-01-020")!, createRandom(seed));
      // A책의 뜻은 "가짜 연장"뿐이지만, 비밀과외의 뜻이 "가짜 확대"라서 함께 내면 정답이 둘이다.
      expect(base.map(({ word: text }) => text)).not.toContain("fakewiden");
    }
  });

  test("틀린 것만 다시 풀 때도 처음 본 책의 뜻으로 낸다", () => {
    let session = startSession(words, [extension], 1);
    session = goOn(giveUp(session, 100));
    while (session.phase !== "done") session = goOn(reply(session, true));
    expect(session.answers.every(({ word_id }) => word_id === "A-01-020")).toBe(true);
    expect(retryMissed(session).question!.word.meaning).toBe("가짜 확대[증축]");
  });
});
