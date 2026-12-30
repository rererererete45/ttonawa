// 일본어 기록 화면의 숫자
import { JAPANESE_TYPES } from "@/lib/logs/rules";
import type { JapaneseType } from "@/lib/quiz/session";
import type { History } from "@/lib/study/history";
import { missRate } from "@/lib/study/priority";
import type { Word } from "@/lib/words/rules";
import { JLPT_LEVELS, type Kanji } from "./rules";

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

/** 단어장마다 단어 수와 본 수. 한자는 원본의 급수로 나눈다. 양쪽에 있는 단어는 양쪽에서 센다. */
export function levelStats(
  history: History, words: readonly Word[], kanji: readonly Kanji[],
): { level: string; words: number; seen: number }[] {
  const kept = words.filter(({ archived }) => !archived);
  const count = (level: string, list: readonly Word[]) => ({
    level, words: list.length, seen: list.filter(({ word_id }) => history.has(word_id)).length,
  });
  const levelOf = new Map(kanji.map((each) => [each.kanji, each.level]));
  const byKanji = Map.groupBy(kept.filter(({ ja }) => ja!.kanji), ({ ja }) => levelOf.get(ja!.kanji) ?? "");
  const byJlpt = Map.groupBy(kept.filter(({ ja }) => ja!.jlpt), ({ ja }) => ja!.jlpt!.level);
  return [
    ...[...new Set(levelOf.values())].flatMap((level) => (byKanji.has(level) ? [count(`한자 ${level}`, byKanji.get(level)!)] : [])),
    ...JLPT_LEVELS.flatMap((level) => (byJlpt.has(level) ? [count(`JLPT ${level}`, byJlpt.get(level)!)] : [])),
  ];
}
