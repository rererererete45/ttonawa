// 일본어 기록 화면의 숫자
import { JAPANESE_TYPES } from "@/lib/logs/rules";
import type { JapaneseType } from "@/lib/quiz/session";
import type { History } from "@/lib/study/history";
import { missRate } from "@/lib/study/priority";
import type { Word } from "@/lib/words/rules";

/** 유형마다 첫 시도로 답한 수와 그중 틀린 수. 푼 유형만, 약한 순이다. 한두 번 푼 유형이 맨 앞에 튀지 않게 한다. */
export function typeStats(history: History): { type: JapaneseType; solved: number; wrongs: number }[] {
  const counts = new Map<string, { solved: number; wrongs: number }>();
  for (const { logs } of history.values()) {
    for (const { q_type, correct } of logs.values()) {
      const { solved, wrongs } = counts.get(q_type) ?? { solved: 0, wrongs: 0 };
      counts.set(q_type, { solved: solved + 1, wrongs: wrongs + (correct ? 0 : 1) });
    }
  }
  return JAPANESE_TYPES
    .flatMap((type) => (counts.has(type) ? [{ type, ...counts.get(type)! }] : []))
    .sort((a, b) => missRate({ attempts: b.solved, wrongs: b.wrongs }) - missRate({ attempts: a.solved, wrongs: a.wrongs }));
}

/** JLPT 급수마다 단어 수와 본 수 */
export function levelStats(
  history: History, words: readonly Word[], levelOf: (day: number) => string,
): { level: string; words: number; seen: number }[] {
  const byLevel = Map.groupBy(words.filter(({ archived }) => !archived), ({ day }) => levelOf(day));
  return [...byLevel].map(([level, list]) => ({
    level, words: list.length, seen: list.filter(({ word_id }) => history.has(word_id)).length,
  }));
}
