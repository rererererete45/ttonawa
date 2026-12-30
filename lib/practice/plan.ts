// 오늘 풀 실전 문제를 고른다 (명세서 6.5). 기록, 문제, 설정과 날짜가 같으면 어느 기기에서나 같다.
import { addDays, daysBetween } from "@/lib/time";
import { RETRY_PERCENT, WEAK_PERCENT } from "./config";
import { solvedOn, type PracticeHistory, type Retry } from "./history";
import { kindStats } from "./kinds";
import type { Kind, Question } from "./rules";

export type Why =
  /** 지금 푸는 Day의 문제 */
  | { kind: "day" }
  /** 약한 유형이라 뒤의 Day에서 앞당겨 냈다. */
  | { kind: "weak" }
  /** 전에 틀린 문제. days는 마지막으로 틀린 지 며칠인가 */
  | { kind: "again"; days: number };

export interface PracticePick {
  question: Question;
  why: Why;
}

export interface PracticePlan {
  /** 하루에 새로 푸는 문제 수 */
  goal: number;
  /** 오늘 푼 문제 수. 새 문제와 다시 푼 문제를 모두 센다. */
  done: number;
  /** 오늘 몫에서 남은 수. 0이면 마쳤다. */
  left: number;
  /** 지금 시작하면 낼 문제. 몫을 마쳤으면 더 풀 묶음이다. */
  picks: readonly PracticePick[];
  /** 아직 안 푼 문제가 있는 첫 Day. 모두 풀었으면 null */
  day: number | null;
  /** 약해서 앞당겨 내는 유형. 약한 순 */
  weakKinds: readonly Kind[];
  /** 다시 풀 날이 됐는데 아직 안 푼 문제 수 */
  waiting: number;
  unsolved: number;
  /** 지금처럼 매일 풀면 모든 문제를 한 번씩 푸는 날. 이미 다 풀었으면 null */
  finishOn: string | null;
}

const inOrder = (a: Question, b: Question) => a.day - b.day || a.no - b.no;

/** 문제가 다시 나온 까닭. 틀린 적이 없거나 이미 두 번 맞혔으면 Day의 문제로 본다. */
export function whyOf(question: Question, history: PracticeHistory, today: string): Why {
  const retry = history.get(question.question_id)?.retry;
  return retry ? { kind: "again", days: daysBetween(retry.missedOn, today) } : { kind: "day" };
}

/** 묶음마다 고르게 섞는다. 중간에 그만둬도 한 묶음만 빠지지 않는다. */
function interleave<T>(...groups: readonly (readonly T[])[]): T[] {
  return groups
    .flatMap((group) => group.map((item, index) => ({ item, at: (index + 0.5) / group.length })))
    .sort((a, b) => a.at - b.at)
    .map(({ item }) => item);
}

/**
 * 한 번도 다시 맞히지 못한 문제를 먼저 낸다. 이미 한 번 맞힌 것은 며칠 늦어져도 손해가 적다.
 * 그다음은 오래 밀린 순이고, 같으면 Day 순서다.
 */
export function dueRetries(
  questions: readonly Question[], history: PracticeHistory, today: string,
): { question: Question; retry: Retry }[] {
  return questions
    .flatMap((question) => {
      const retry = question.archived ? null : history.get(question.question_id)?.retry;
      return retry && retry.due <= today ? [{ question, retry }] : [];
    })
    .sort((a, b) =>
      a.retry.rights - b.retry.rights ||
      (a.retry.due < b.retry.due ? -1 : a.retry.due > b.retry.due ? 1 : inOrder(a.question, b.question)));
}

/**
 * 새 문제 size개. 대부분은 앞 Day부터 순서대로이고, 약한 유형이 있으면 일부를 뒤의 Day에서 앞당긴다.
 * 문제 수가 정해져 있어 한 유형을 며칠 만에 다 써 버리지 않게, 앞당기는 수는 남은 날에 고르게 나눈 만큼까지다.
 */
function takeFresh(
  unsolved: readonly Question[], size: number, goal: number, weakKinds: readonly Kind[],
): { front: Question[]; weak: Question[] } {
  const share = weakKinds.length > 0 ? Math.floor((size * WEAK_PERCENT) / 100) : 0;
  const [front, rest] = [unsolved.slice(0, size - share), unsolved.slice(size - share)];
  const daysLeft = Math.max(1, Math.ceil(unsolved.length / goal));
  const weak: Question[] = [];
  for (const kind of weakKinds) {
    const same = rest.filter((question) => question.kind === kind);
    const count = unsolved.filter((question) => question.kind === kind).length;
    weak.push(...same.slice(0, Math.min(share - weak.length, Math.ceil(count / daysLeft))));
  }
  const fill = rest.filter((question) => !weak.includes(question)).slice(0, share - weak.length);
  return { front: [...front, ...fill], weak };
}

export function planPractice({
  questions, history, goal, today,
}: {
  questions: readonly Question[];
  history: PracticeHistory;
  goal: number;
  today: string;
}): PracticePlan {
  const unsolved = questions
    .filter(({ question_id, archived }) => !archived && !history.has(question_id))
    .sort(inOrder);
  const retries = dueRetries(questions, history, today);
  const weakKinds = kindStats(questions, history).list
    .filter(({ isWeak }) => isWeak)
    .sort((a, b) => b.weakness - a.weakness)
    .map(({ kind }) => kind);

  const solved = solvedOn(history, today);
  // 새 문제가 모자라면 그 자리도 다시 풀 문제로 채운다.
  const spare = Math.max(0, goal - solved.fresh - unsolved.length);
  // 많이 밀리면 더 낸다. 틀린 까닭을 잊기 전에 다시 풀어야 한다. 새 문제의 수는 줄이지 않아 끝나는 날은 그대로다.
  const usual = Math.floor((goal * RETRY_PERCENT.usual) / 100);
  const isBusy = retries.length + solved.again > usual * 2;
  const most = (isBusy ? Math.floor((goal * RETRY_PERCENT.busy) / 100) : usual) + spare;
  const freshLeft = Math.min(Math.max(0, goal - solved.fresh), unsolved.length);
  const againLeft = Math.min(Math.max(0, most - solved.again), retries.length);
  const left = freshLeft + againLeft;
  // 몫을 마쳤으면 같은 규칙으로 한 묶음을 더 만든다.
  const [fresh, again] = left > 0 ? [freshLeft, againLeft] : [Math.min(goal, unsolved.length), most];
  const { front, weak } = takeFresh(unsolved, fresh, goal, weakKinds);

  return {
    goal,
    done: solved.fresh + solved.again,
    left,
    picks: interleave<PracticePick>(
      front.map((question) => ({ question, why: { kind: "day" } })),
      weak.map((question) => ({ question, why: { kind: "weak" } })),
      retries.slice(0, again).map(({ question, retry }) => ({
        question, why: { kind: "again", days: daysBetween(retry.missedOn, today) },
      })),
    ),
    day: unsolved[0]?.day ?? null,
    weakKinds,
    waiting: retries.length,
    unsolved: unsolved.length,
    finishOn: unsolved.length > 0
      ? addDays(today, Math.ceil((unsolved.length - freshLeft) / goal))
      : null,
  };
}
