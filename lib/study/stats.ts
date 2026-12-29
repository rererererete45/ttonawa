// 기록 화면과 오늘 화면의 숫자
import type { PracticeHistory } from "@/lib/practice/history";
import { addDays } from "@/lib/time";
import type { Word } from "@/lib/words/rules";
import type { History, WordStudy } from "./history";

export interface DayCount {
  day: string;
  /** 그날 첫 시도로 답한 수. 카드와 실전 문제, 듣기의 빈칸도 센다. */
  count: number;
  /** 틀린 수. 실전 문제에서 찍어서 맞힌 것도 넣는다. */
  wrongs: number;
}

/** 공부한 날마다 센다. 가져온 기록은 그날 공부한 것이 아니라 뺀다. */
export function countByDay(
  history: History, ...solved: readonly PracticeHistory[]
): ReadonlyMap<string, DayCount> {
  const days = new Map<string, DayCount>();
  const add = ({ day, correct }: { day: string; correct: boolean }) => {
    const known = days.get(day) ?? { day, count: 0, wrongs: 0 };
    days.set(day, { day, count: known.count + 1, wrongs: known.wrongs + (correct ? 0 : 1) });
  };
  for (const { tries } of history.values()) tries.filter(({ isImport }) => !isImport).forEach(add);
  for (const each of solved) for (const { tries } of each.values()) tries.forEach(add);
  return days;
}

/** 오늘까지 최근 며칠. 쉰 날은 0이고 최근 날이 앞에 온다. */
export const recentDays = (days: ReadonlyMap<string, DayCount>, today: string, length: number): DayCount[] =>
  Array.from({ length }, (_, index) => {
    const day = addDays(today, -index);
    return days.get(day) ?? { day, count: 0, wrongs: 0 };
  });

/** 연속 학습일. 오늘 아직 풀지 않았으면 어제까지로 센다. */
export function streakOf(days: ReadonlyMap<string, DayCount>, today: string): number {
  let day = days.has(today) ? today : addDays(today, -1);
  let streak = 0;
  for (; days.has(day); day = addDays(day, -1)) streak += 1;
  return streak;
}

/** 많이 틀린 순. 같으면 오답률이 높은 것, 그다음 책 순서. 시트에서 없어진 단어는 뺀다. */
export function mostMissed(
  history: History, words: readonly Word[], count: number,
): { word: Word; study: WordStudy }[] {
  return words
    .flatMap((word) => {
      const study = history.get(word.word_id);
      return study && study.wrongs > 0 ? [{ word, study }] : [];
    })
    .sort((a, b) => b.study.wrongs - a.study.wrongs || a.study.attempts - b.study.attempts)
    .slice(0, count);
}

/** 하루에 푼 수를 칠할 진하기. 0이면 쉰 날이고 4가 가장 진하다. */
const DEPTHS = [1, 10, 20, 40];
export const depthOf = (count: number): number => DEPTHS.filter((least) => count >= least).length;
