// 기록에서 실전 문제마다의 상태를 계산한다 (명세서 6.5). 기록만 보므로 어느 기기에서나 같다.
import { isPractice, parseAnsweredAt, type LogEntry } from "@/lib/logs/rules";
import { addDays, kstDay } from "@/lib/time";
import { RETRY_DAYS } from "./config";

export interface PracticeTry {
  time: number;
  day: string;
  correct: boolean;
  ms: number;
}

export interface QuestionStudy {
  question_id: string;
  /** 푼 순서대로. 하나는 있다. */
  tries: readonly PracticeTry[];
  /** 틀린 문제면 다시 풀 내용, 아니면 null */
  retry: Retry | null;
}

export interface Retry {
  /** 마지막으로 틀린 날 */
  missedOn: string;
  /** 틀린 뒤 서로 다른 날에 맞힌 수. RETRY_DAYS의 길이가 되면 빠진다. */
  rights: number;
  /** 추천이 다시 낼 날 */
  due: string;
}

/** 한 번이라도 푼 문제의 상태 */
export type PracticeHistory = ReadonlyMap<string, QuestionStudy>;
export const NO_PRACTICE: PracticeHistory = new Map();

/**
 * 단어와 달리 기억이 흐려질 때를 재지 않는다. 같은 문제를 자주 풀면 문법이나 어휘가 아니라 답을 외우기 때문이다.
 * 그래서 맞힌 문제는 다시 내지 않고, 틀린 문제만 답을 잊을 만한 간격을 두고 서로 다른 날에 두 번 맞힐 때까지 낸다.
 */
function retryOf(tries: readonly PracticeTry[]): Retry | null {
  let retry = null as Retry | null;
  let countedOn = "";
  for (const { day, correct } of tries) {
    if (!correct) {
      retry = { missedOn: day, rights: 0, due: addDays(day, RETRY_DAYS[0]) };
      countedOn = day;
    } else if (retry && day > countedOn) {
      const rights = retry.rights + 1;
      retry = rights < RETRY_DAYS.length ? { ...retry, rights, due: addDays(day, RETRY_DAYS[rights]) } : null;
      countedOn = day;
    }
  }
  return retry;
}

export function practiceHistoryOf(entries: readonly LogEntry[]): PracticeHistory {
  const byQuestion = new Map<string, Map<string, { entry: LogEntry; time: number }>>();
  for (const entry of entries) {
    const time = isPractice(entry) ? parseAnsweredAt(entry.answered_at) : null;
    if (time === null) continue;
    const known = byQuestion.get(entry.word_id) ?? new Map();
    // 겹친 log_id는 한 번만 센다.
    byQuestion.set(entry.word_id, known.set(entry.log_id, { entry, time }));
  }
  return new Map(
    [...byQuestion].map(([question_id, each]) => {
      const tries = [...each.values()]
        .sort((a, b) => a.time - b.time || (a.entry.log_id < b.entry.log_id ? -1 : 1))
        .map(({ entry, time }) => ({
          time, day: kstDay(time), correct: entry.correct, ms: entry.response_ms,
        }));
      return [question_id, { question_id, tries, retry: retryOf(tries) }];
    }),
  );
}

/** 오늘 처음 푼 문제와 다시 푼 문제의 수. 어느 범위로 풀었든 센다. */
export function solvedOn(history: PracticeHistory, day: string): { fresh: number; again: number } {
  let [fresh, again] = [0, 0];
  for (const { tries } of history.values()) {
    if (!tries.some((each) => each.day === day)) continue;
    if (tries[0].day === day) fresh += 1;
    else again += 1;
  }
  return { fresh, again };
}
