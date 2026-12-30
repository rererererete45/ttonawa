// 추천에 쓰는 FSRS의 상태를 사람이 읽을 수 있는 말과 그림으로 바꾼다. 새로 추정하는 값은 없다.
import { addDays, daysBetween } from "@/lib/time";
import type { Word } from "@/lib/words/rules";
import type { History } from "./history";
import { recallAfter, type Schedule } from "./schedule";

/**
 * 안정도는 기억할 확률이 90%로 떨어질 때까지의 날 수다.
 * 그래서 "며칠쯤 기억하는가"로 나눠도 뜻이 달라지지 않는다.
 */
export const LEVELS = [
  { key: "long", from: 21, label: "3주 넘게 기억" },
  { key: "middle", from: 7, label: "1주~3주 기억" },
  { key: "short", from: 0, label: "1주 안에 잊음" },
] as const;
export type Level = (typeof LEVELS)[number]["key"];

export const levelOf = ({ stability }: Schedule): Level =>
  LEVELS.find(({ from }) => stability >= from)!.key;

export interface Memory {
  counts: Record<Level, number>;
  /** 한 번이라도 푼 단어 */
  seen: number;
  /** 아직 풀지 않은 단어 */
  unseen: number;
}

/** 보관한 단어와 시트에서 없어진 단어는 세지 않는다. */
export function memoryOf(history: History, words: readonly Word[]): Memory {
  const counts: Record<Level, number> = { long: 0, middle: 0, short: 0 };
  let [seen, unseen] = [0, 0];
  for (const { word_id, archived } of words) {
    if (archived) continue;
    const study = history.get(word_id);
    if (!study) unseen += 1;
    else {
      seen += 1;
      counts[levelOf(study.schedule)] += 1;
    }
  }
  return { counts, seen, unseen };
}

export interface DueDay {
  day: string;
  count: number;
}

/** 오늘부터 며칠 동안 복습할 단어 수. 지난 것은 오늘로 센다. */
export function dueDays(history: History, words: readonly Word[], today: string, length: number): DueDay[] {
  const counts = Array.from({ length }, () => 0);
  for (const { word_id, archived } of words) {
    const study = history.get(word_id);
    if (archived || !study) continue;
    const away = Math.max(0, daysBetween(today, study.schedule.due));
    if (away < length) counts[away] += 1;
  }
  return counts.map((count, index) => ({ day: addDays(today, index), count }));
}

/** 시험에 나온 단어가 다시 나올 날과 그 수. 가까운 날부터 */
export function nextDays(history: History, ids: Iterable<string>): DueDay[] {
  const counts = new Map<string, number>();
  for (const id of new Set(ids)) {
    const due = history.get(id)?.schedule.due;
    if (due) counts.set(due, (counts.get(due) ?? 0) + 1);
  }
  return [...counts].map(([day, count]) => ({ day, count })).sort((a, b) => (a.day < b.day ? -1 : 1));
}

export interface CurvePoint {
  /** 마지막으로 푼 날부터 지난 날 수. 날의 중간도 있다. */
  away: number;
  recall: number;
}

/** 마지막으로 푼 날부터 잊어 가는 곡선. length일 뒤까지 steps개로 나눈다. */
export function curveOf(schedule: Schedule, length: number, steps = 24): CurvePoint[] {
  // 처음에 가파르게 떨어지므로 앞쪽을 촘촘히 재야 곡선이 꺾여 보이지 않는다.
  return Array.from({ length: steps + 1 }, (_, index) => {
    const away = length * (index / steps) ** 2;
    return { away, recall: recallAfter(away, schedule) };
  });
}
