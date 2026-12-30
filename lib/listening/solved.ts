// 파트별 연습과 시험에서 푼 것 (명세서 5.8). 결과 화면이 함께 쓴다.
import type { HeardAnswer, Picks } from "./heard";
import type { HeardKind } from "./kinds";
import type { PartScore } from "./exam";
import { isRight } from "./rules";
import type { Task } from "./tasks";

export interface Solved {
  task: Task;
  id: string;
  kind: HeardKind;
  /** 고른 보기. 고르지 않았으면 null */
  picked: number | null;
  correct: boolean;
}

/** Part 1과 2에서 푼 것. 한 풀이에서 다시 낸 문제는 처음 답만 센다. */
export const solvedItems = (tasks: readonly Task[], answers: readonly HeardAnswer[]): Solved[] =>
  tasks.flatMap((task) => {
    const [{ id, kind }] = task.questions;
    const first = answers.find(({ item, attempt }) => item.line_id === id && attempt === 1);
    return first ? [{ task, id, kind, picked: first.picked, correct: first.correct }] : [];
  });

/** Part 3과 4의 한 세트에서 푼 것 */
export const solvedSet = (task: Task, picks: Picks): Solved[] =>
  task.questions.map(({ id, kind }, at) => {
    const picked = picks[at] ?? null;
    return { task, id, kind, picked, correct: isRight(task.article.questions[at], picked) };
  });

export const scoresOf = (solved: readonly Solved[]): PartScore[] =>
  ([1, 2, 3, 4] as const).flatMap((part) => {
    const mine = solved.filter(({ task }) => task.part === part);
    return mine.length > 0 ? [{ part, total: mine.length, right: mine.filter(({ correct }) => correct).length }] : [];
  });

export interface KindScore {
  part: Task["part"];
  kind: HeardKind;
  right: number;
  total: number;
}
/** 유형마다 맞힌 수. 많이 틀린 것부터 */
export const kindScores = (solved: readonly Solved[]): KindScore[] =>
  [...Map.groupBy(solved, ({ task, kind }) => `${Math.min(task.part, 3)} ${kind}`).values()]
    .map((each) => ({
      part: each[0].task.part, kind: each[0].kind, total: each.length, right: each.filter(({ correct }) => correct).length,
    }))
    .sort((a, b) => (b.total - b.right) - (a.total - a.right) || a.right / a.total - b.right / b.total || a.part - b.part);
