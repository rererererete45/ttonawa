// 답안 기록의 모양 (명세서 8장 logs). 화면에서도 쓸 수 있게 서버 코드를 넣지 않는다.
import { languageOfId } from "@/lib/languages";
import { parseLineId } from "@/lib/listening/rules";
import { parseQuestionId } from "@/lib/practice/rules";
import { parseWordId } from "@/lib/words/rules";

/** 실전 문제의 답. word_id 칸에는 문제 번호를, word 칸에는 정답을 적는다. */
export const PRACTICE_TYPES = ["part5", "part6", "part7"] as const;
/** 토익 듣기의 답. word_id 칸에는 들은 줄의 번호를, word 칸에는 정답을 적는다. */
export const LISTENING_TYPES = ["part1", "part2", "part3", "part4"] as const;
/** 일본어 낱말의 답. word_id 칸에는 `J-01-001` 형식의 번호를 적는다. */
export const JAPANESE_TYPES = ["ja_read", "ja2ko", "ko2ja", "ja_write", "ja_hear"] as const;
export const Q_TYPES = [
  "en2ko", "ko2en", "hear", "type", "blank", "card", "import", ...PRACTICE_TYPES, "dictation", ...LISTENING_TYPES, ...JAPANESE_TYPES,
] as const;
export const SCOPES = ["today", "range", "wrong", "words"] as const;
export const DEVICES = ["android", "windows", "mac", "other"] as const;

/** 시트의 한 줄. 열 이름과 순서는 logs 탭과 같다. */
export interface LogEntry {
  /** 기기에서 만든 UUID. 같은 기록이 두 번 올라와도 하나로 센다. */
  log_id: string;
  /** 시험 한 번의 묶음. "틀린 것만 다시"도 같은 묶음이다. */
  session_id: string;
  /** 답한 시각. 한국 시간 ISO 8601 */
  answered_at: string;
  /** 단어의 번호. 실전 문제면 문제의 번호 */
  word_id: string;
  word: string;
  q_type: (typeof Q_TYPES)[number];
  scope: (typeof SCOPES)[number];
  /** 1이 첫 시도. 실전 문제의 2는 앞의 답이 찍은 것이었다는 표시다. */
  attempt: number;
  correct: boolean;
  user_answer: string;
  response_ms: number;
  /** 1~4. 단어의 첫 시도만 적는다. */
  grade: number | null;
  device: (typeof DEVICES)[number];
  example_id: string;
}

/** 단어가 아니라 실전 문제를 푼 기록인가. 단어의 복습일과 오답노트에는 넣지 않는다. */
export const isPractice = ({ q_type }: Pick<LogEntry, "q_type">): boolean =>
  (PRACTICE_TYPES as readonly string[]).includes(q_type);

/** 듣기의 빈칸을 채운 기록인가. word_id 칸에는 줄의 번호를, word 칸에는 빈칸의 정답을 적는다. */
export const isDictation = ({ q_type }: Pick<LogEntry, "q_type">): boolean => q_type === "dictation";

/** 토익 듣기의 문제를 푼 기록인가 */
export const isHeard = ({ q_type }: Pick<LogEntry, "q_type">): boolean =>
  (LISTENING_TYPES as readonly string[]).includes(q_type);

/** 단어의 복습일과 오답노트에 쓰는 기록인가 */
export const isAboutWord = (entry: Pick<LogEntry, "q_type">): boolean =>
  !isPractice(entry) && !isDictation(entry) && !isHeard(entry);

/** 기록이 가리키는 번호가 유형에 맞는가 */
export const hasValidId = ({ word_id, q_type }: Pick<LogEntry, "word_id" | "q_type">): boolean => {
  if (isPractice({ q_type })) return parseQuestionId(word_id) !== null;
  if (isDictation({ q_type }) || isHeard({ q_type })) return parseLineId(word_id) !== null;
  const isJapanese = (JAPANESE_TYPES as readonly string[]).includes(q_type);
  return parseWordId(word_id) !== null && isJapanese === (languageOfId(word_id) === "ja");
};

/** 요청 하나에 담는 한도. 서버의 본문 한도보다 작게 나눈다. */
export const MAX_ENTRIES = 100;
export const MAX_PUSH_BYTES = 64 * 1024;
/** 칸에 적는 글자 수 */
export const MAX_ANSWER = 500;
export const MAX_WORD = 200;
export const MAX_RESPONSE_MS = 24 * 60 * 60 * 1000;

/** GET /api/logs의 응답 */
export interface LogPage {
  entries: LogEntry[];
  /** 읽지 못해 뺀 행의 수 */
  skipped: number;
  /** 읽던 자리가 달라져 처음부터 다시 읽었다. 기기에 있던 것은 버려야 한다. */
  reset: boolean;
  /** 마지막으로 읽은 행과 그 행의 log_id. 다음에 그대로 보낸다. */
  row: number;
  last: string;
  /** 뒤에 더 있는가 */
  more: boolean;
}

/** POST /api/logs의 응답 */
export interface PushResult {
  /** 시트에 있는 것이 확인된 log_id */
  saved: string[];
  /** 값이 잘못돼 받지 않은 log_id */
  rejected: string[];
}

/** 시각이 한국 시간 ISO 8601이면 밀리초로, 아니면 null */
export function parseAnsweredAt(text: string): number | null {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,3})?\+09:00$/.test(text)) return null;
  const time = Date.parse(text);
  return Number.isNaN(time) ? null : time;
}
