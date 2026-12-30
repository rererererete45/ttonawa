// 시험 한 번을 숫자로 돌아본다. 화면의 진행 띠, 연속 정답, 결과가 모두 여기의 값을 쓴다.
import { JAPANESE_TYPES } from "@/lib/logs/rules";
import type { QuestionType, Session } from "./session";

/** 이번 차례의 카드를 지금 상태로 나눈 수. 합은 이번 차례에 푸는 카드의 수다. */
export interface Progress {
  /** 한 번에 맞힌 카드 */
  clean: number;
  /** 틀렸다가 맞힌 카드 */
  recovered: number;
  /** 틀려서 다시 나올 카드 */
  returning: number;
  /** 아직 답하지 않았거나, 맞혔지만 한 번 더 확인할 카드 */
  fresh: number;
}

export function progressOf({ answers, roundStart, queue, question, phase }: Session): Progress {
  const missed = new Set<string>();
  const solved = new Set<string>();
  for (const { word_id, correct } of answers.slice(roundStart)) (correct ? solved : missed).add(word_id);
  const waiting = new Set(queue.map(({ word }) => word.word_id));
  // 답하기 전의 카드도 아직 남은 카드다.
  if (question && phase === "ask") waiting.add(question.word.word_id);
  const count = (ids: Iterable<string>, test: (id: string) => boolean) => [...ids].filter(test).length;
  // 다시 맞혔어도 한 번 더 확인할 카드는 아직 끝난 것이 아니다.
  return {
    clean: count(solved, (id) => !missed.has(id) && !waiting.has(id)),
    recovered: count(solved, (id) => missed.has(id) && !waiting.has(id)),
    returning: count(waiting, (id) => missed.has(id)),
    fresh: count(waiting, (id) => !missed.has(id)),
  };
}

/** 지금까지 이어서 맞힌 수 */
export function runNow({ answers }: Session): number {
  return answers.length - 1 - answers.findLastIndex(({ correct }) => !correct);
}

export interface Review {
  /** 첫 시도의 결과를 푼 순서대로 */
  first: readonly { word_id: string; correct: boolean }[];
  /** 가장 길게 이어서 맞힌 수. 다시 푼 답도 센다. */
  longestRun: number;
  /** 첫 시도에 걸린 시간의 중간값. 한 문제에서 오래 멈춰도 흔들리지 않는다. */
  typicalMs: number;
  /** 푼 유형만, 정해진 순서대로 */
  byType: readonly { type: QuestionType; right: number; total: number }[];
}

const TYPES: readonly QuestionType[] = ["en2ko", "ko2en", "hear", "type", ...JAPANESE_TYPES];

export function reviewOf({ answers }: Session): Review {
  const first = answers.filter(({ attempt }) => attempt === 1);
  let [run, longestRun] = [0, 0];
  for (const { correct } of answers) {
    run = correct ? run + 1 : 0;
    longestRun = Math.max(longestRun, run);
  }
  const times = first.map(({ response_ms }) => response_ms).sort((a, b) => a - b);
  const middle = times.length / 2;
  const typicalMs = times.length === 0 ? 0 : (times[Math.ceil(middle) - 1] + times[Math.floor(middle)]) / 2;
  return {
    first: first.map(({ word_id, correct }) => ({ word_id, correct })),
    longestRun,
    typicalMs,
    byType: TYPES.flatMap((type) => {
      const asked = first.filter(({ q_type }) => q_type === type);
      return asked.length > 0
        ? [{ type, right: asked.filter(({ correct }) => correct).length, total: asked.length }]
        : [];
    }),
  };
}
