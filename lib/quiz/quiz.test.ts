import { describe, expect, test } from "vitest";
import { foldWords } from "@/lib/words/places";
import type { Word } from "@/lib/words/rules";
import { sensesOf } from "@/lib/words/compare";
import { createPool, isTypeable, judgeTyped, makeOptions } from "./pool";
import { createRandom, shuffle } from "./random";
import {
  choose, countFirstTry, giveUp, goOn, gradeOf, missedWords, retryMissed, startSession, submitTyped,
  type Session,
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
      let session = startSession(words, words, 10, seed);
      for (let turn = 0; session.phase !== "done"; turn += 1) session = goOn(reply(session, turn % 3 !== 0));
      return JSON.stringify(session.answers);
    };
    expect(play(7)).toBe(play(7));
    expect(play(7)).not.toBe(play(8));
  });

  test("틀린 단어는 2~4문제 뒤에 직전과 다른 유형으로, 맞힐 때까지 나온다", () => {
    const gaps = new Set<number>();
    for (let seed = 0; seed < 300; seed += 1) {
      const random = createRandom(seed + 1000);
      let session = startSession(words, words, [1, 2, 3, 5, 12, 0][seed % 6], seed);
      const asked: string[] = [];
      const lastType = new Map<string, string>();
      const waiting = new Map<string, { at: number; behind: number }>();
      while (session.phase !== "done") {
        const { word: now, type, again, number } = session.question!;
        asked.push(now.word_id);
        expect(number).toBe(asked.length);
        expect(again).toBe(lastType.has(now.word_id));
        expect(type).not.toBe(lastType.get(now.word_id));
        if (type === "type") expect(isTypeable(now)).toBe(true);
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
        const right = random.next() < 0.5;
        const behind = session.queue.length;
        session = reply(session, right);
        if (!right) waiting.set(now.word_id, { at: asked.length, behind });
        session = goOn(session);
      }
      expect(waiting.size).toBe(0);
      const solved = session.answers.filter(({ correct }) => correct).map(({ word_id }) => word_id);
      expect(solved).toHaveLength(session.total);
      expect(new Set(solved).size).toBe(session.total);
    }
    expect([...gaps].sort()).toEqual([2, 3, 4]);
  });

  test("이미 답했으면 다시 눌러도 바뀌지 않는다", () => {
    const start = startSession(words, words, 5, 3);
    expect(goOn(start)).toBe(start);
    const answered = reply(start, false);
    expect(reply(answered, true)).toBe(answered);
    expect(giveUp(answered, 1)).toBe(answered);
  });

  /** 쓰기 문제가 처음에 나오는 시험 */
  function typeFirst(target: Word, all: Word[]): Session {
    for (let seed = 0; ; seed += 1) {
      const session = startSession(all, [target], 0, seed);
      if (session.question?.type === "type") return session;
    }
  }

  test("뜻이 같은 다른 단어와 한글은 기록하지 않고 다시 받고, 모르겠으면 오답으로 넘어간다", () => {
    const start = typeFirst(applicant, [applicant, candidate, ...fakes(8, "B")]);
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
    let session = startSession(words, words, 10, 3);
    while (session.question!.type === "type") session = goOn(reply(session, true));
    const { word_id } = session.question!.word;
    session = giveUp(session, 800);
    expect(session.phase).toBe("wrong");
    expect(session.answers.at(-1)).toMatchObject({ word_id, attempt: 1, correct: false, user_answer: "", grade: 1 });
    expect(session.queue.map(({ word }) => word.word_id)).toContain(word_id);
  });

  test("틀린 것만 다시는 같은 시험의 다음 시도로 센다", () => {
    let session = startSession(words, words, 6, 5);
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
    for (const { attempt, grade } of later) expect([attempt, grade]).toEqual([3, null]);
    expect(countFirstTry(session)).toBe(4);
    // 이번 차례에 틀린 단어가 없으면 더 풀 것이 없다.
    expect(retryMissed(session)).toBe(session);
  });

  test("보관한 단어는 내지 않고, 낼 단어가 없으면 바로 끝난다", () => {
    const hidden = { ...applicant, archived: true };
    expect(startSession(words, [hidden], 0, 1)).toMatchObject({ phase: "done", total: 0 });
  });
});

test.each([
  ["en2ko", true, 8000, 3], ["en2ko", true, 8001, 2], ["type", true, 15000, 3],
  ["type", true, 15001, 2], ["ko2en", false, 100, 1],
] as const)("등급 %s %s %dms → %d", (type, correct, ms, grade) => {
  expect(gradeOf(type, correct, ms)).toBe(grade);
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
    let session = startSession(words, [extension], 0, 1);
    session = goOn(giveUp(session, 100));
    while (session.phase !== "done") session = goOn(reply(session, true));
    expect(session.answers.every(({ word_id }) => word_id === "A-01-020")).toBe(true);
    expect(retryMissed(session).question!.word.meaning).toBe("가짜 확대[증축]");
  });
});
