// 기록에서 단어마다의 학습 상태를 계산한다 (명세서 6장, 9장 4번). 기록만 보므로 언제 다시 계산해도 같다.
import { languageOfId, type Language } from "@/lib/languages";
import { isAboutWord, parseAnsweredAt, type LogEntry } from "@/lib/logs/rules";
import { wrongNote, type WrongNoteItem } from "@/lib/logs/wrong-note";
import { kstDay } from "@/lib/time";
import { KNOWN_MS } from "./config";
import { DEFAULT_WEIGHTS, scheduleOf, type Review, type Schedule, type Weights } from "./schedule";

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
  /** 이 계산에 쓴 기록. 한 시험에서 다시 푼 답도 있다. */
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

const isChoice = ({ q_type }: LogEntry) => q_type !== "type" && q_type !== "card" && q_type !== "import";

/** 시트에서 등급 칸이 지워졌을 때만 맞았는지로 대신한다. */
const gradeIn = ({ grade, correct }: LogEntry): number =>
  grade !== null && [1, 2, 3, 4].includes(grade) ? grade : correct ? 3 : 1;

interface Timed {
  entry: LogEntry;
  /** 푼 시각(밀리초) */
  time: number;
}

/** 푼 순서대로. 시각이 같아도 기기마다 같은 결과가 나오게 log_id로 순서를 정한다. */
const inTimeOrder = (logs: Iterable<LogEntry>): Timed[] =>
  [...logs].map((entry) => ({ entry, time: parseAnsweredAt(entry.answered_at)! }))
    .sort((a, b) => a.time - b.time || (a.entry.log_id < b.entry.log_id ? -1 : 1));

/** 토익은 철자를 묻지 않는다. 뜻을 골라 본 적이 있는 단어면, 못 쓴 것은 잊은 것으로 세지 않는다. */
function spellingTest(inOrder: readonly Timed[]): (entry: LogEntry) => boolean {
  const hasChoice = inOrder.some(({ entry }) => isChoice(entry));
  return ({ q_type, correct }) => q_type === "type" && !correct && hasChoice;
}

/**
 * 한 단어의 답을 기억을 계산할 등급으로 바꾼다 (명세서 6.1).
 * - 처음 보자마자 맞힌 단어는 새로 외운 것이 아니라 이미 알던 것이다(4).
 * - 맞혔어도 그날 틀린 적이 있으면 처음 것은 찍은 것이다(1).
 * - 답을 본 시험에서 다시 맞힌 것은 방금 본 것을 옮긴 것에 가깝다(2).
 */
export function reviewsOf(logs: Iterable<LogEntry>): Review[] {
  const inOrder = inTimeOrder(logs);
  const isSpelling = spellingTest(inOrder);
  const asked = inOrder.filter(({ entry }) => !isSpelling(entry));
  const reviews = asked.map(({ entry, time }) =>
    ({ time, grade: entry.attempt > 1 && entry.correct ? 2 : gradeIn(entry) }));
  const [first] = asked;
  if (!first) return reviews;
  if (isChoice(first.entry) && first.entry.correct && first.entry.response_ms <= KNOWN_MS) reviews[0].grade = 4;
  const firstDay = kstDay(first.time);
  if (asked.some(({ entry, time }) => !entry.correct && kstDay(time) === firstDay)) reviews[0].grade = 1;
  return reviews;
}

function studyWord(word_id: string, logs: ReadonlyMap<string, LogEntry>, weights: Weights): WordStudy {
  const inOrder = inTimeOrder(logs.values());
  const isSpelling = spellingTest(inOrder);
  // 한 시험에서 다시 푼 답은 기억에만 쓰고, 시도와 오답으로 세지 않는다.
  const tries = inOrder.filter(({ entry }) => entry.attempt === 1).map(({ entry, time }): Try => ({
    time,
    day: kstDay(time),
    correct: entry.correct,
    scope: entry.scope,
    isQuiz: entry.q_type !== "card" && entry.q_type !== "import" && !isSpelling(entry),
    isImport: entry.q_type === "import",
  }));
  const quiz = tries.filter(({ isQuiz }) => isQuiz);
  const { entry: last } = inOrder.at(-1)!;
  return {
    word_id,
    word: last.word,
    tries,
    schedule: scheduleOf(reviewsOf(logs.values()), word_id, weights),
    lastAnsweredAt: last.answered_at,
    attempts: quiz.length,
    wrongs: quiz.filter(({ correct }) => !correct).length,
    note: wrongNote([...logs.values()])[0] ?? null,
    logs,
  };
}

const USED = ["answered_at", "word", "q_type", "scope", "attempt", "correct", "grade", "response_ms"] as const;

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
export function* updateHistory(
  before: History, entries: readonly LogEntry[], weights: Weights = DEFAULT_WEIGHTS,
): Generator<void, History> {
  const byWord = new Map<string, Map<string, LogEntry>>();
  for (const entry of entries) {
    // 겹친 log_id는 한 번만 센다.
    if (!isAboutWord(entry) || parseAnsweredAt(entry.answered_at) === null) continue;
    const logs = byWord.get(entry.word_id);
    if (logs) logs.set(entry.log_id, entry);
    else byWord.set(entry.word_id, new Map([[entry.log_id, entry]]));
  }
  yield;
  const after = new Map<string, WordStudy>();
  for (const [word_id, logs] of byWord) {
    // 다시 푼 답만 있고 첫 답을 잃었으면 셀 수 없다.
    if (![...logs.values()].some(({ attempt }) => attempt === 1)) continue;
    const known = before.get(word_id);
    if (known && known.schedule.weights === weights && sameLogs(known.logs, logs)) after.set(word_id, known);
    else {
      after.set(word_id, studyWord(word_id, logs, weights));
      yield;
    }
  }
  return after;
}

/** 멈추지 않고 끝까지 계산한다. */
export function historyOf(
  entries: readonly LogEntry[], before: History = NO_HISTORY, weights: Weights = DEFAULT_WEIGHTS,
): History {
  const steps = updateHistory(before, entries, weights);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}
