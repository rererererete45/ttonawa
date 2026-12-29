// 테스트용 문제와 기록. 문장과 단어는 모두 지어낸 것이다.
import { sampleLog } from "@/lib/logs/fixture";
import type { LogEntry } from "@/lib/logs/rules";
import { partOf, type Kind, type Question } from "./rules";

export function sampleQuestion(changes: Partial<Question> = {}): Question {
  return {
    question_id: "P-01-101", day: 1, no: 1, kind: "vocab",
    text: "The zorp team will ------- the made-up plan.",
    options: ["blim", "blam", "blom", "blum"], answer: 0,
    ko: "", note: "", terms: [], archived: false, ...changes,
  };
}

/** Day마다 kinds의 순서대로 문제가 하나씩 있는 문제집 */
export const makeQuestions = (days: number, kinds: readonly Kind[]): Question[] =>
  Array.from({ length: days }, (_, day) =>
    kinds.map((kind, index) =>
      sampleQuestion({
        question_id: `P-${String(day + 1).padStart(2, "0")}-${String(index + 1).padStart(3, "0")}`,
        day: day + 1, no: index + 1, kind,
      })),
  ).flat();

/** 어느 날에 문제를 푼 기록 한 줄 */
export const practiceLog = (
  { question_id, kind }: Pick<Question, "question_id" | "kind">, day: string, correct = true,
  changes: Partial<LogEntry> = {},
): LogEntry =>
  sampleLog({
    word_id: question_id, word: "blim", q_type: `part${partOf(kind)}`, answered_at: `${day}T12:00:00.000+09:00`,
    // 날마다 다른 시험이다.
    session_id: `session-${day}`, correct, user_answer: correct ? "blim" : "blam", response_ms: 20_000, grade: null, ...changes,
  });

/** 그날 맞힌 문제에 `찍었어요`를 눌러 더 남긴 줄 */
export const guessLog = (
  question: Pick<Question, "question_id" | "kind">, day: string, changes: Partial<LogEntry> = {},
): LogEntry =>
  practiceLog(question, day, false, {
    attempt: 2, user_answer: "찍었어요", answered_at: `${day}T12:00:30.000+09:00`, ...changes,
  });
