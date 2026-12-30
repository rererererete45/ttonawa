// 테스트용 기록. 단어는 지어낸 것이거나 명세서에 있는 것이다.
import type { LogEntry } from "./rules";

export function sampleLog(changes: Partial<LogEntry> = {}): LogEntry {
  return {
    log_id: crypto.randomUUID(),
    session_id: "11111111-1111-4111-8111-111111111111",
    answered_at: "2026-12-28T09:00:00.000+09:00",
    word_id: "A-01-001",
    word: "resume",
    q_type: "en2ko",
    scope: "range",
    attempt: 1,
    correct: true,
    user_answer: "이력서",
    // 처음 보자마자 맞힌 것(3초 안)은 다르게 다루므로 그보다 길게 둔다.
    response_ms: 4000,
    grade: changes.attempt && changes.attempt > 1 ? null : changes.correct === false ? 1 : 3,
    device: "mac",
    example_id: "",
    ...changes,
  };
}
