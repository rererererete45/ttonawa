// 기록에서 단어마다의 학습 상태를 계산한다 (명세서 6장, 9장 4번). 기록만 보므로 언제 다시 계산해도 같다.
import { languageOfId, type Language } from "@/lib/languages";
import { isAboutWord, parseAnsweredAt, type LogEntry } from "@/lib/logs/rules";
import { wrongNote, type WrongNoteItem } from "@/lib/logs/wrong-note";
import { kstDay } from "@/lib/time";
import { KNOWN_MS } from "./config";
import { scheduleOf, type Review, type Schedule } from "./schedule";

/** 첫 시도 하나 */
export interface Try {
  /** 푼 시각(밀리초)과 한국 시간의 날짜 */
  time: number;
  day: string;
  correct: boolean;
  scope: LogEntry["scope"];
  /**
   * 뜻을 아는지 잰 시험 문제인가. 카드와 가져온 기록은 시도와 오답 수에 넣지 않는다 (명세서 6.2).
   * 뜻은 고를 줄 아는데 철자만 틀린 쓰기도 넣지 않는다.
   */
  isQuiz: boolean;
  /** 기존 암기장에서 가져왔는가. 그날 공부한 것이 아니다. */
  isImport: boolean;
}

export interface WordStudy {
  word_id: string;
  /** 마지막 기록에 적힌 단어 */
  word: string;
  /** 푼 순서대로. 하나는 있다. */
  tries: readonly Try[];
  schedule: Schedule;
  /** 마지막으로 푼 시각. 기록에 적힌 그대로 */
  lastAnsweredAt: string;
  /** 지금까지 시험에서 첫 시도한 수와 그중 틀린 수 */
  attempts: number;
  wrongs: number;
  /** 오답노트에 있으면 그 내용 */
  note: WrongNoteItem | null;
  /** 이 계산에 쓴 기록 */
  logs: ReadonlyMap<string, LogEntry>;
}

/** 첫 시도가 한 번이라도 있는 단어의 상태 */
export type History = ReadonlyMap<string, WordStudy>;
export const NO_HISTORY: History = new Map();

const split = new WeakMap<History, Record<Language, History>>();
/** 한 언어의 단어만. 화면마다 묻기 때문에 한 번 가른 것을 기억한다. */
export function historyIn(history: History, language: Language): History {
  let parts = split.get(history);
  if (!parts) {
    const { en = [], ja = [] } = Object.groupBy(history, ([id]) => languageOfId(id));
    // 일본어를 시작하지 않았으면 그대로 돌려준다. 새로 만들면 화면이 다시 계산한다.
    parts = { en: ja.length === 0 ? history : new Map(en), ja: new Map(ja) };
    split.set(history, parts);
  }
  return parts[language];
}

/** 시트에서 등급 칸이 지워졌을 때만 맞았는지로 대신한다. */
const gradeIn = ({ grade, correct }: LogEntry): number =>
  grade !== null && [1, 2, 3, 4].includes(grade) ? grade : correct ? 3 : 1;

const isChoice = ({ q_type }: LogEntry) => q_type !== "type" && q_type !== "card" && q_type !== "import";

function studyWord(word_id: string, logs: ReadonlyMap<string, LogEntry>): WordStudy {
  const inOrder = [...logs.values()]
    .map((entry) => ({ entry, time: parseAnsweredAt(entry.answered_at)! }))
    // 시각이 같아도 기기마다 같은 결과가 나오게 log_id로 순서를 정한다.
    .sort((a, b) => a.time - b.time || (a.entry.log_id < b.entry.log_id ? -1 : 1));
  // 토익은 철자를 묻지 않는다. 뜻을 골라 본 적이 있는 단어면, 못 쓴 것은 잊은 것으로 세지 않는다.
  const hasChoice = inOrder.some(({ entry }) => isChoice(entry));
  const isSpelling = ({ q_type, correct }: LogEntry) => q_type === "type" && !correct && hasChoice;
  const tries = inOrder.map(({ entry, time }): Try => ({
    time,
    day: kstDay(time),
    correct: entry.correct,
    scope: entry.scope,
    isQuiz: entry.q_type !== "card" && entry.q_type !== "import" && !isSpelling(entry),
    isImport: entry.q_type === "import",
  }));
  const reviews: Review[] = [];
  for (const [index, { entry }] of inOrder.entries()) {
    const { day } = tries[index];
    // 같은 날 또 맞힌 것은 외웠는지 확인한 것이다. 하루도 지나지 않아 복습일을 늦출 까닭이 되지 않는다.
    if (isSpelling(entry) || (entry.correct && reviews.at(-1)?.day === day)) continue;
    reviews.push({ day, grade: gradeIn(entry) });
  }
  // 처음 보자마자 맞힌 단어는 새로 외운 것이 아니라 이미 알던 것이다. 며칠 뒤가 아니라 한 주쯤 뒤에 확인한다.
  const first = inOrder[0].entry;
  if (isChoice(first) && first.correct && first.response_ms <= KNOWN_MS) reviews[0].grade = 4;
  const quiz = tries.filter(({ isQuiz }) => isQuiz);
  const { entry: last } = inOrder.at(-1)!;
  return {
    word_id,
    word: last.word,
    tries,
    schedule: scheduleOf(reviews, word_id),
    lastAnsweredAt: last.answered_at,
    attempts: quiz.length,
    wrongs: quiz.filter(({ correct }) => !correct).length,
    note: wrongNote([...logs.values()])[0] ?? null,
    logs,
  };
}

const USED = ["answered_at", "word", "q_type", "scope", "correct", "grade", "response_ms"] as const;

function sameLogs(a: ReadonlyMap<string, LogEntry>, b: ReadonlyMap<string, LogEntry>): boolean {
  if (a.size !== b.size) return false;
  for (const [id, entry] of a) {
    const other = b.get(id);
    if (other !== entry && (!other || USED.some((name) => other[name] !== entry[name]))) return false;
  }
  return true;
}

/**
 * 기록이 달라진 단어만 처음부터 다시 계산한다. 단어 하나의 기록은 몇 줄뿐이라, 예전 기록이 늦게
 * 끼어들어도 따로 맞출 것 없이 한꺼번에 계산한 것과 같다.
 * 단어 하나를 끝낼 때마다 멈춰서, 부르는 쪽이 화면에 차례를 넘길 수 있다.
 */
export function* updateHistory(before: History, entries: readonly LogEntry[]): Generator<void, History> {
  const byWord = new Map<string, Map<string, LogEntry>>();
  for (const entry of entries) {
    // 실전 문제와, 한 시험에서 다시 푼 답은 반영하지 않는다. 겹친 log_id는 한 번만 센다.
    if (!isAboutWord(entry) || entry.attempt !== 1 || parseAnsweredAt(entry.answered_at) === null) continue;
    const logs = byWord.get(entry.word_id);
    if (logs) logs.set(entry.log_id, entry);
    else byWord.set(entry.word_id, new Map([[entry.log_id, entry]]));
  }
  yield;
  const after = new Map<string, WordStudy>();
  for (const [word_id, logs] of byWord) {
    const known = before.get(word_id);
    if (known && sameLogs(known.logs, logs)) after.set(word_id, known);
    else {
      after.set(word_id, studyWord(word_id, logs));
      yield;
    }
  }
  return after;
}

/** 멈추지 않고 끝까지 계산한다. */
export function historyOf(entries: readonly LogEntry[], before: History = NO_HISTORY): History {
  const steps = updateHistory(before, entries);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}
