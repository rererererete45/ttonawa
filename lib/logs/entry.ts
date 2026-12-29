// 시험의 답을 기록 한 줄로 바꾼다.
import type { Answer } from "@/lib/quiz/session";
import { toKstIso } from "@/lib/time";
import type { Word } from "@/lib/words/rules";
import { MAX_ANSWER, MAX_RESPONSE_MS, MAX_WORD, type LogEntry } from "./rules";

/** 시험 한 번에 똑같은 칸. "틀린 것만 다시"로 이어 풀어도 그대로다. */
export type Run = Pick<LogEntry, "session_id" | "scope" | "device">;

/** 붙여 넣은 줄바꿈이나 너무 긴 답 때문에 서버가 기록을 거절하지 않게 다듬는다. */
const clean = (text: string, max: number) =>
  [...text.toWellFormed().replace(/\p{Cc}+/gu, " ")].slice(0, max).join("");

export function toLogEntry(answer: Answer, word: Word, run: Run, now: number, id: string): LogEntry {
  return {
    ...answer,
    ...run,
    log_id: id,
    answered_at: toKstIso(now),
    word: clean(word.word, MAX_WORD),
    user_answer: clean(answer.user_answer, MAX_ANSWER),
    response_ms: Math.min(Math.max(answer.response_ms, 0), MAX_RESPONSE_MS),
    example_id: "",
  };
}

export function deviceOf(userAgent: string): LogEntry["device"] {
  if (/Android/i.test(userAgent)) return "android";
  if (/Windows/i.test(userAgent)) return "windows";
  return /Macintosh/i.test(userAgent) ? "mac" : "other";
}
