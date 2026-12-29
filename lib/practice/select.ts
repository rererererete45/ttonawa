// 추천이 아니라 직접 고른 범위의 문제 (명세서 5.7)
import type { PracticeHistory } from "./history";
import { dueRetries } from "./plan";
import { PRACTICE_DAYS, type Kind, type Question } from "./rules";

export interface DayProgress {
  day: number;
  total: number;
  solved: number;
  /** 처음에 맞힌 수 */
  rights: number;
}

export function dayProgress(questions: readonly Question[], history: PracticeHistory): DayProgress[] {
  const days = Array.from({ length: PRACTICE_DAYS }, (_, index) => ({ day: index + 1, total: 0, solved: 0, rights: 0 }));
  for (const { question_id, day, archived } of questions) {
    const at = days[day - 1];
    if (archived || !at) continue;
    const tries = history.get(question_id)?.tries;
    at.total += 1;
    if (tries) at.solved += 1;
    if (tries?.[0].correct) at.rights += 1;
  }
  return days;
}

const usable = (questions: readonly Question[]) => questions.filter(({ archived }) => !archived);

export const inDay = (questions: readonly Question[], day: number): Question[] =>
  usable(questions).filter((question) => question.day === day).sort((a, b) => a.no - b.no);

/** 안 푼 문제를 Day 순서대로 먼저, 그다음 푼 지 오래된 것부터 */
export function ofKinds(
  questions: readonly Question[], history: PracticeHistory, kinds: readonly Kind[],
): Question[] {
  const lastTime = ({ question_id }: Question) => history.get(question_id)?.tries.at(-1)!.time ?? 0;
  return usable(questions)
    .filter(({ kind }) => kinds.includes(kind))
    .sort((a, b) => lastTime(a) - lastTime(b) || a.day - b.day || a.no - b.no);
}

/** 틀린 뒤 서로 다른 날에 두 번 맞히지 않은 문제. 다시 풀 날이 된 것부터, 그다음 날이 가까운 순 */
export function missedQuestions(
  questions: readonly Question[], history: PracticeHistory, today: string,
): Question[] {
  const due = dueRetries(questions, history, today).map(({ question }) => question);
  const later = usable(questions)
    .flatMap((question) => {
      const retry = history.get(question.question_id)?.retry;
      return retry && retry.due > today ? [{ question, due: retry.due }] : [];
    })
    .sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.question.day - b.question.day || a.question.no - b.question.no))
    .map(({ question }) => question);
  return [...due, ...later];
}
