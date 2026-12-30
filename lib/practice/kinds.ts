// 유형마다 얼마나 약한지 센다 (명세서 6.5).
import {
  ALL_WINDOW, GOAL_SECONDS, KIND_LEAST, KIND_MARGIN, KIND_PRIOR, KIND_WINDOW, SLOW_TIMES,
} from "./config";
import type { PracticeHistory, PracticeTry } from "./history";
import { KINDS, type Kind, type Question } from "./rules";

export interface KindStat {
  kind: Kind;
  /** 문제 수와 그중 푼 수, 처음에 틀리거나 찍은 수 */
  total: number;
  solved: number;
  wrongs: number;
  /** 약점. 0~1이고 클수록 약하다. */
  weakness: number;
  /** 내 평균보다 약해서 추천이 앞당겨 내는가 */
  isWeak: boolean;
}

export interface KindStats {
  list: readonly KindStat[];
  average: number;
}

/** 틀렸거나 찍었으면 1, 맞혔지만 오래 걸렸으면 0.5 */
export const missOf = (kind: Kind, { correct, ms }: Pick<PracticeTry, "correct" | "ms">): number =>
  correct ? (ms > GOAL_SECONDS[kind] * 1000 * SLOW_TIMES ? 0.5 : 0) : 1;

const sum = (values: readonly number[]) => values.reduce((total, each) => total + each, 0);

/** 처음 푼 답 하나 */
export interface FirstTry<Name extends string> {
  kind: Name;
  id: string;
  time: number;
  /** 0~1. 틀렸으면 1 */
  miss: number;
  correct: boolean;
}
export type Weakness<Name extends string> = Omit<KindStat, "kind" | "total"> & { kind: Name };

/** 처음 푼 답들로 유형마다의 약점을 낸다. 듣기의 유형도 같은 규칙으로 센다. */
export function weaknessOf<Name extends string>(
  kinds: readonly Name[], tries: readonly FirstTry<Name>[],
): { average: number; list: Weakness<Name>[] } {
  const firsts = [...tries].sort((a, b) => b.time - a.time || (a.id < b.id ? -1 : 1));
  const recent = firsts.slice(0, ALL_WINDOW).map(({ miss }) => miss);
  const average = (sum(recent) + 1) / (recent.length + 2);
  return {
    average,
    list: kinds.map((kind) => {
      const mine = firsts.filter((each) => each.kind === kind);
      const misses = mine.slice(0, KIND_WINDOW).map(({ miss }) => miss);
      const weakness = (sum(misses) + KIND_PRIOR * average) / (misses.length + KIND_PRIOR);
      return {
        kind, solved: mine.length, wrongs: mine.filter(({ correct }) => !correct).length, weakness,
        isWeak: misses.length >= KIND_LEAST && weakness >= average + KIND_MARGIN,
      };
    }),
  };
}

/** 다시 푼 답은 답을 기억해서 맞힐 수 있어, 처음 푼 답만 센다. 보관한 문제는 뺀다. */
export function kindStats(questions: readonly Question[], history: PracticeHistory): KindStats {
  const { average, list } = weaknessOf(KINDS, questions.flatMap(({ question_id, kind, archived }) => {
    const first = archived ? undefined : history.get(question_id)?.tries[0];
    return first ? [{ kind, id: question_id, time: first.time, miss: missOf(kind, first), correct: first.correct }] : [];
  }));
  return {
    average,
    list: list.map((each) => ({
      ...each, total: questions.filter(({ kind, archived }) => kind === each.kind && !archived).length,
    })),
  };
}
