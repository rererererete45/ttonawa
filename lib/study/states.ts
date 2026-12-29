// states 탭에 적는 복습 상태의 사본 (명세서 8장). 앱은 이 값을 계산에 쓰지 않는다.
import { MAX_WORD, parseAnsweredAt } from "@/lib/logs/rules";
import { InputError } from "@/lib/words/input";
import { parseWordId } from "@/lib/words/rules";
import type { History } from "./history";

/** 시트의 한 줄. 열 이름과 순서는 states 탭과 같다. */
export interface StateRow {
  word_id: string;
  word: string;
  /** 다음 복습일. 한국 시간의 날짜 */
  due: string;
  /** 마지막 학습 시각 */
  last_review: string;
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  state: number;
  attempts: number;
  wrongs: number;
  in_wrong_note: boolean;
}

/** 단어 번호 순서라 기록을 어떤 순서로 읽었든 같은 표가 된다. */
export function toStateRows(history: History): StateRow[] {
  return [...history.values()]
    .sort((a, b) => (a.word_id < b.word_id ? -1 : 1))
    .map(({ word_id, word, schedule, lastAnsweredAt, attempts, wrongs, note }) => ({
      word_id,
      word,
      due: schedule.due,
      last_review: lastAnsweredAt,
      stability: schedule.stability,
      difficulty: schedule.difficulty,
      reps: schedule.reps,
      lapses: schedule.lapses,
      state: schedule.state,
      attempts,
      wrongs,
      in_wrong_note: note !== null,
    }));
}

/** 요청 하나로 통째로 바꾼다. Vercel의 본문 한도 4.5MB보다 작다. */
export const MAX_STATES = 12_000;
export const MAX_STATES_BYTES = 4 * 1024 * 1024;

const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const isPositive = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

function isDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\d$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
}

function readRow(value: unknown): StateRow | null {
  if (typeof value !== "object" || value === null) return null;
  const { word_id, word, due, last_review, stability, difficulty, reps, lapses, state, attempts, wrongs, in_wrong_note } =
    value as Record<string, unknown>;
  const valid =
    typeof word_id === "string" && parseWordId(word_id) !== null &&
    typeof word === "string" && [...word].length <= MAX_WORD && word.isWellFormed() && !/\p{Cc}/u.test(word) &&
    isDay(due) &&
    typeof last_review === "string" && parseAnsweredAt(last_review) !== null &&
    isPositive(stability) && isPositive(difficulty) &&
    isCount(reps) && isCount(lapses) && isCount(state) && state <= 3 &&
    isCount(attempts) && isCount(wrongs) && wrongs <= attempts &&
    typeof in_wrong_note === "boolean";
  // 모르는 열은 버리고 아는 열만 옮긴다.
  return valid
    ? { word_id, word, due, last_review, stability, difficulty, reps, lapses, state, attempts, wrongs, in_wrong_note }
    : null;
}

/** 통째로 바꾸는 표라서 한 줄이라도 잘못되면 모두 받지 않는다. */
export function readStateRows(value: unknown): StateRow[] {
  if (!Array.isArray(value) || value.length > MAX_STATES) {
    throw new InputError({ states: `상태를 ${MAX_STATES}개까지 보내 주세요.` });
  }
  const rows = value.map(readRow);
  if (rows.includes(null) || new Set(rows.map((row) => row!.word_id)).size !== rows.length) {
    throw new InputError({ states: "값이 잘못됐거나 겹친 단어가 있어요." });
  }
  return rows as StateRow[];
}
