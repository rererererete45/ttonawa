import { expect, test } from "vitest";
import { createRandom } from "@/lib/quiz/random";
import { sampleLine } from "./fixture";
import { answerHeard, itemOf, nextHeard, startHeard } from "./heard";
import type { Article, Role } from "./rules";
import { kindScores, scoresOf, solvedItems, solvedSet } from "./solved";
import { tasksOf } from "./tasks";

const make = (id: string, section: string, lines: [Role, string][]): Article => {
  const made = lines.map(([role, en], at) => ({ ...sampleLine(at + 1, en, at * 6, `뜻 ${at}`), line_id: `L${id}-${String(at + 1).padStart(3, "0")}`, role }));
  return {
    id, book: 9, no: 1, section, unit: "지어낸 교재 / 1강", track: id, title: "지어낸 편", title_ko: "", terms: [], lines: made,
    questions: section === "Part 1" ? [] : made.filter(({ role }) => role === "Q").map(({ line_id }, at) => ({
      line_id, choices: section === "Part 2" ? [] : ["a", "b", "c", "d"], answer: at, also: at === 1 ? [2] : [], evidence: [], graphic: "", note: "",
    })),
  };
};
const photo = make("9-01", "Part 1", [["A", "A man is blimming."], ["B", "A zorp is here."], ["C", "A zorp has been blimmed."], ["D", "A zorp is being blimmed."]]);
const talk = make("9-02", "Part 3", [["M", "Hello."], ["Q", "What is the problem?"], ["Q", "What will the man do next?"], ["Q", "What is the zorp?"]]);

test("한 풀이에서 다시 낸 문제는 처음 답만 센다", () => {
  const [task] = tasksOf([photo]);
  let round = startHeard([itemOf(photo, task.questions[0].id, createRandom(1))!]);
  round = nextHeard(answerHeard(round, 2, 900));
  // 다시 나온 것은 그 문장만 듣는 문제다.
  expect(round.queue[0].scene).toBe("");
  round = nextHeard(answerHeard(round, round.queue[0].answer, 900));
  expect([round.phase, round.answers.length]).toEqual(["done", 2]);
  expect(solvedItems([task], round.answers)).toEqual([{ task, id: "L9-01-001", kind: "person", picked: 2, correct: false }]);
});

test("세트는 문제마다 세고, 고르지 않은 것은 틀린 것이다", () => {
  const [task] = tasksOf([talk]);
  const solved = solvedSet(task, [0, 2, null]);
  expect(solved.map(({ correct, picked, kind }) => [correct, picked, kind])).toEqual([[true, 0, "trouble"], [true, 2, "next"], [false, null, "detail"]]);
  expect(scoresOf(solved)).toEqual([{ part: 3, right: 2, total: 3 }]);
  // 많이 틀린 유형이 앞에 온다.
  expect(kindScores([...solved, ...solvedSet(task, [1, 0, 0])]).map(({ kind, right, total }) => [kind, right, total])).toEqual([
    ["detail", 0, 2], ["trouble", 1, 2], ["next", 1, 2],
  ]);
});
