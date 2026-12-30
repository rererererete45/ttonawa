// 단어는 지어낸 것이다.
import { describe, expect, test } from "vitest";
import { sampleLog } from "@/lib/logs/fixture";
import type { LogEntry } from "@/lib/logs/rules";
import { createRandom } from "@/lib/quiz/random";
import { formatWordId, type Word } from "@/lib/words/rules";
import { chooseFrom, createCoach } from "./coach";
import { historyOf } from "./history";

const words = Array.from({ length: 12 }, (_, no): Word => ({
  word_id: formatWordId({ book: "A", day: 1, no: no + 1 }), book: "A", day: 1, no: no + 1, topic: "",
  word: `made${"abcdefghijkl"[no]}`, pos: "명사", meaning: `지어낸 뜻 ${no}`, memo: "", archived: false, updated_at: "",
}));
const log = (word: Word, day: string, changes: Partial<LogEntry> = {}) =>
  sampleLog({ word_id: word.word_id, word: word.word, answered_at: `2026-12-${day}T09:00:00.000+09:00`, ...changes });

describe("단어마다 알맞은 문제", () => {
  test("기록이 없으면 처음 보는 단어, 1주를 못 버티면 배우는 중, 넘으면 익힌 단어다", () => {
    const [fresh, learning, known] = words;
    const { stageOf } = createCoach(historyOf([log(learning, "20"), log(known, "20", { grade: 4 })]), words);
    expect([fresh, learning, known].map(({ word_id }) => stageOf(word_id))).toEqual(["new", "learning", "known"]);
  });

  test("전에 대신 골랐던 단어를 뜻으로도 철자로도 찾고, 최근 것부터 한 번씩 알려 준다", () => {
    const [target, a, b, c] = words;
    const wrong = (day: string, user_answer: string, changes: Partial<LogEntry> = {}) =>
      log(target, day, { correct: false, grade: 1, user_answer, ...changes });
    const { confusedWith } = createCoach(historyOf([
      wrong("20", a.meaning), wrong("21", b.word, { q_type: "ko2en" }), wrong("22", a.meaning), wrong("23", ""),
      wrong("24", "madez", { q_type: "type" }), log(target, "25", { user_answer: target.meaning }), log(c, "20"),
    ]), words);
    expect(confusedWith(target.word_id)).toEqual([a.word_id, b.word_id]);
    expect(confusedWith(c.word_id)).toEqual([]);
    expect(confusedWith("A-01-099")).toEqual([]);
  });
});

test("같은 범위를 또 풀면 안 본 단어, 복습일이 된 단어, 나머지, 오늘 본 단어 순서로 고른다", () => {
  const [due, later, today] = [words.slice(0, 3), words.slice(3, 6), words.slice(6, 9)];
  const history = historyOf([
    ...due.map((word) => log(word, "10")), ...later.map((word) => log(word, "27", { grade: 4 })), ...today.map((word) => log(word, "28")),
  ]);
  const choose = (count: number, seed = 1) => chooseFrom(words, count, history, "2026-12-28", createRandom(seed));
  const group = (list: readonly Word[]) => new Set(list.map(({ word_id }) => word_id));
  const all = choose(0);
  expect(all).toHaveLength(12);
  expect([0, 3, 6, 9].map((from) => group(all.slice(from, from + 3)))).toEqual(
    [words.slice(9), due, later, today].map(group),
  );
  expect(group(choose(3))).toEqual(group(words.slice(9)));
  expect(choose(0, 2)).not.toEqual(all);
});
