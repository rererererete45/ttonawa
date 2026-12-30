// 오답노트 (명세서 5.4). 기록만 보고 계산하므로 언제 다시 계산해도 같다.
import { kstDay } from "@/lib/time";
import { isAboutWord, parseAnsweredAt, type LogEntry } from "./rules";

export interface WrongNoteItem {
  word_id: string;
  /** 첫 시도에서 틀린 횟수 */
  misses: number;
  /** 마지막으로 틀린 시각(밀리초) */
  missedAt: number;
  /** 틀린 뒤 처음 맞힌 날. 다른 날 한 번 더 맞히면 빠진다. 아직 못 맞혔으면 null */
  rightDay: string | null;
}

/**
 * 첫 시도에서 틀리면 들어가고, 그 뒤 서로 다른 날에 두 번 연속 첫 시도로 맞히면 빠진다.
 * 뜻을 골라 본 적이 있는 단어면 철자를 못 쓴 것은 세지 않는다. 토익은 철자를 묻지 않는다.
 * 올라온 순서가 아니라 푼 시각 순서로 보고, 겹친 log_id는 한 번만 센다.
 * 최근에 틀린 단어가 앞에 온다.
 */
export function wrongNote(entries: readonly LogEntry[]): WrongNoteItem[] {
  const firstTries = new Map<string, { entry: LogEntry; time: number }>();
  for (const entry of entries) {
    // 기존 암기장에서 가져온 기록은 시험이 아니고, 실전 문제는 따로 모은다.
    if (entry.attempt !== 1 || entry.q_type === "import" || !isAboutWord(entry)) continue;
    const time = parseAnsweredAt(entry.answered_at);
    if (time !== null) firstTries.set(entry.log_id, { entry, time });
  }
  const inOrder = [...firstTries.values()].sort(
    // 시각이 같아도 기기마다 같은 결과가 나오게 log_id로 순서를 정한다.
    (a, b) => a.time - b.time || (a.entry.log_id < b.entry.log_id ? -1 : 1),
  );

  const chosen = new Set(inOrder.filter(({ entry }) => entry.q_type !== "type").map(({ entry }) => entry.word_id));
  const note = new Map<string, WrongNoteItem>();
  const misses = new Map<string, number>();
  for (const { entry: { word_id, correct, q_type }, time } of inOrder) {
    if (!correct && q_type === "type" && chosen.has(word_id)) continue;
    if (!correct) {
      const count = (misses.get(word_id) ?? 0) + 1;
      misses.set(word_id, count);
      note.set(word_id, { word_id, misses: count, missedAt: time, rightDay: null });
      continue;
    }
    const item = note.get(word_id);
    if (!item) continue;
    const day = kstDay(time);
    if (item.rightDay === null) item.rightDay = day;
    else if (item.rightDay !== day) note.delete(word_id);
  }
  return [...note.values()].sort((a, b) => b.missedAt - a.missedAt);
}
