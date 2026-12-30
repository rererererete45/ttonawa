// 실전 문제 한 번의 진행 (명세서 5.7). 한 번에 푸는 동안 같은 문제를 또 내지 않는다.
import { MAX_ANSWER, MAX_RESPONSE_MS, MAX_WORD, type LogEntry } from "@/lib/logs/rules";
import type { Run } from "@/lib/logs/entry";
import { toKstIso } from "@/lib/time";
import { CAUSES, type Cause } from "./history";
import type { PracticePick } from "./plan";
import { partOf, type Question } from "./rules";

export interface PracticeAnswer {
  /** 고른 보기. 모르겠다고 했으면 null */
  picked: number | null;
  correct: boolean;
  /** 맞힌 뒤 `찍었어요`를 눌렀는가 */
  guessed: boolean;
  /** 틀리거나 찍은 까닭. 고르지 않아도 된다. */
  cause: Cause | null;
  ms: number;
}

/** 알고 맞혔는가. 찍어서 맞힌 것은 틀린 것과 똑같이 다룬다. */
export const isKnown = ({ correct, guessed }: PracticeAnswer): boolean => correct && !guessed;

export interface PracticeSession {
  picks: readonly PracticePick[];
  /** 푼 순서대로. picks와 자리가 같다. */
  answers: readonly PracticeAnswer[];
  /** done이면 모두 풀었다. */
  phase: "ask" | "answered" | "done";
}

export const startPractice = (picks: readonly PracticePick[]): PracticeSession =>
  ({ picks, answers: [], phase: picks.length > 0 ? "ask" : "done" });

/** 지금 화면에 있는 문제가 몇 번째인지. 0부터 */
export const indexOf = ({ answers, phase }: PracticeSession): number =>
  phase === "ask" ? answers.length : answers.length - 1;

/** 이미 답했으면 아무 일도 없다. */
export function answer(session: PracticeSession, picked: number | null, ms: number): PracticeSession {
  if (session.phase !== "ask") return session;
  const { question } = session.picks[session.answers.length];
  if (picked !== null && question.options[picked] === undefined) return session;
  const result = { picked, correct: picked === question.answer, guessed: false, cause: null, ms: Math.round(ms) };
  return { ...session, answers: [...session.answers, result], phase: "answered" };
}

/** 방금 맞힌 답을 찍었다고 표시한다. 틀렸거나 이미 표시했으면 아무 일도 없다. */
export function markGuessed(session: PracticeSession): PracticeSession {
  const last = session.answers.at(-1);
  if (session.phase !== "answered" || !last || !isKnown(last)) return session;
  return { ...session, answers: [...session.answers.slice(0, -1), { ...last, guessed: true }] };
}

/** 방금 틀리거나 찍은 까닭을 고른다. 다른 것을 누르면 바뀐다. */
export function markCause(session: PracticeSession, cause: Cause): PracticeSession {
  const last = session.answers.at(-1);
  if (session.phase !== "answered" || !last || isKnown(last) || last.cause === cause) return session;
  return { ...session, answers: [...session.answers.slice(0, -1), { ...last, cause }] };
}

export function goOn(session: PracticeSession): PracticeSession {
  if (session.phase !== "answered") return session;
  return { ...session, phase: session.answers.length < session.picks.length ? "ask" : "done" };
}

/** logs 탭의 한 줄. 단어의 자리에 문제 번호와 정답을 적는다. */
export function toPracticeEntry(
  { picked, correct, ms }: Pick<PracticeAnswer, "picked" | "correct" | "ms">, question: Question, run: Run, now: number, id: string,
): LogEntry {
  return {
    ...run,
    log_id: id,
    answered_at: toKstIso(now),
    word_id: question.question_id,
    word: question.options[question.answer].slice(0, MAX_WORD),
    q_type: `part${partOf(question.kind)}`,
    attempt: 1,
    correct,
    user_answer: picked === null ? "" : question.options[picked].slice(0, MAX_ANSWER),
    response_ms: Math.min(Math.max(ms, 0), MAX_RESPONSE_MS),
    grade: null,
    example_id: "",
  };
}

/** `찍었어요`를 누르면 답한 줄은 그대로 두고 더 남기는 한 줄. 읽을 때 둘을 합친다 (history.ts). */
export const toGuessEntry = (...answered: Parameters<typeof toPracticeEntry>): LogEntry =>
  ({ ...toPracticeEntry(...answered), attempt: 2, correct: false, user_answer: "찍었어요" });

/** 틀린 까닭을 고르면 더 남기는 한 줄. 답한 줄은 그대로 둔다. */
export const toCauseEntry = (cause: Cause, ...answered: Parameters<typeof toPracticeEntry>): LogEntry =>
  ({ ...toPracticeEntry(...answered), attempt: 2, correct: false, user_answer: CAUSES[cause] });
