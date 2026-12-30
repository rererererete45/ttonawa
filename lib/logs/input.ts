// API가 받은 기록을 검사한다. 받은 JSON을 믿지 않는다.
import { InputError } from "@/lib/words/input";
import {
  DEVICES, hasValidId, JAPANESE_TYPES, LISTENING_TYPES, MAX_ANSWER, MAX_ENTRIES, MAX_RESPONSE_MS, MAX_WORD, parseAnsweredAt, PRACTICE_TYPES,
  type LogEntry,
} from "./rules";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** 지금 앱이 만드는 것만 받는다. 카드와 예문 빈칸은 화면이 생길 때 더한다. */
const WORD_TYPES = ["en2ko", "ko2en", "hear", "type", ...JAPANESE_TYPES] as const;
const Q_TYPES = [...WORD_TYPES, ...PRACTICE_TYPES, "dictation", ...LISTENING_TYPES] as const;
const SCOPES = ["today", "range", "wrong"] as const;

const isOneOf = <T>(list: readonly T[], value: unknown): value is T => list.includes(value as T);
const isText = (value: unknown, max: number): value is string =>
  typeof value === "string" && [...value].length <= max && value.isWellFormed() && !/\p{Cc}/u.test(value);
const isInteger = (value: unknown, min: number, max: number): value is number =>
  Number.isSafeInteger(value) && (value as number) >= min && (value as number) <= max;

/**
 * 등급은 단어의 첫 시도에만 있고, 맞혔는지와 어긋나지 않아야 한다. 몇 초부터 느린 것으로 볼지는 앱의 버전마다
 * 달라질 수 있다. 여기서 다시 계산해 맞춰 보면 새 버전이 나오기 전에 푼 기록이 버려진다.
 */
function isGrade(grade: unknown, q_type: (typeof Q_TYPES)[number], attempt: number, correct: boolean): grade is number | null {
  if (attempt !== 1 || !isOneOf(WORD_TYPES, q_type)) return grade === null;
  return correct ? isInteger(grade, 2, 4) : grade === 1;
}

/** 잘못된 칸이 하나라도 있으면 null. 등급은 시도와 정답 여부에 맞아야 한다 (명세서 6.1). */
function readEntry(value: unknown): LogEntry | null {
  if (typeof value !== "object" || value === null) return null;
  const { log_id, session_id, answered_at, word_id, word, q_type, scope, attempt, correct } =
    value as Record<string, unknown>;
  const { user_answer, response_ms, grade, device, example_id } = value as Record<string, unknown>;
  const valid =
    isText(log_id, 36) && UUID.test(log_id) &&
    isText(session_id, 36) && UUID.test(session_id) &&
    typeof answered_at === "string" && parseAnsweredAt(answered_at) !== null &&
    isOneOf(Q_TYPES, q_type) && typeof word_id === "string" && hasValidId({ word_id, q_type }) &&
    isText(word, MAX_WORD) && word !== "" &&
    isOneOf(SCOPES, scope) &&
    isInteger(attempt, 1, 10_000) &&
    typeof correct === "boolean" &&
    isText(user_answer, MAX_ANSWER) &&
    isInteger(response_ms, 0, MAX_RESPONSE_MS) &&
    isGrade(grade, q_type, attempt, correct) &&
    isOneOf(DEVICES, device) &&
    example_id === "";
  // 모르는 열은 버리고 아는 열만 옮긴다.
  return valid
    ? {
        log_id, session_id, answered_at, word_id, word, q_type, scope, attempt, correct,
        user_answer, response_ms, grade, device, example_id,
      }
    : null;
}

/**
 * 잘못된 기록 하나 때문에 나머지가 막히지 않게 따로 가려낸다.
 * 한 요청에 같은 log_id가 두 번 있으면 앞의 것만 쓴다.
 */
export function readEntries(value: unknown): { entries: LogEntry[]; rejected: string[] } {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_ENTRIES) {
    throw new InputError({ entries: `기록을 1개부터 ${MAX_ENTRIES}개까지 보내 주세요.` });
  }
  const entries = new Map<string, LogEntry>();
  const rejected: string[] = [];
  for (const each of value as unknown[]) {
    const entry = readEntry(each);
    if (entry) {
      if (!entries.has(entry.log_id)) entries.set(entry.log_id, entry);
      continue;
    }
    const id = (each as { log_id?: unknown } | null)?.log_id;
    if (typeof id === "string" && id.length <= 100) rejected.push(id);
  }
  return { entries: [...entries.values()], rejected };
}
