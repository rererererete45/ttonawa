// 듣고 빈칸 채우기 한 번의 진행 (명세서 5.8). 모두 순수 함수다.
import type { Run } from "@/lib/logs/entry";
import { MAX_ANSWER, MAX_RESPONSE_MS, MAX_WORD, type LogEntry } from "@/lib/logs/rules";
import { shuffle, type Random } from "@/lib/quiz/random";
import { toKstIso } from "@/lib/time";
import { blanksOf, isSame, type Line } from "./rules";

export interface DictationAnswer {
  line: Line;
  /** 빈칸마다 적은 답. 모르겠다고 했으면 비어 있다. */
  filled: readonly string[];
  correct: boolean;
  /** 이번에 이 줄을 몇 번째로 푼 것인지 */
  attempt: number;
  ms: number;
}

export interface Dictation {
  total: number;
  /** 앞에서부터 낸다. 맨 앞이 지금 푸는 줄이다. */
  queue: readonly Line[];
  phase: "ask" | "answered" | "done";
  answers: readonly DictationAnswer[];
}

/** 틀린 줄은 이만큼 뒤에 다시 낸다. */
const GAP = 2;

export const startDictation = (lines: readonly Line[]): Dictation => {
  const queue = lines.filter(({ en }) => blanksOf(en).length > 0);
  return { total: queue.length, queue, phase: queue.length > 0 ? "ask" : "done", answers: [] };
};

export function answerLine(state: Dictation, filled: readonly string[], ms: number): Dictation {
  const [line] = state.queue;
  if (state.phase !== "ask" || !line) return state;
  const correct = blanksOf(line.en).every((answer, index) => isSame(filled[index] ?? "", answer));
  const attempt = state.answers.filter((each) => each.line === line).length + 1;
  return { ...state, phase: "answered", answers: [...state.answers, { line, filled, correct, attempt, ms: Math.round(ms) }] };
}

/** 맞힌 줄은 빠지고, 틀린 줄은 몇 줄 뒤에 다시 나온다. */
export function nextLine(state: Dictation): Dictation {
  if (state.phase !== "answered") return state;
  const [line, ...rest] = state.queue;
  const queue = state.answers.at(-1)!.correct ? rest : [...rest.slice(0, GAP), line, ...rest.slice(GAP)];
  return { ...state, queue, phase: queue.length > 0 ? "ask" : "done" };
}

/** 줄의 첫 낱말이라 대문자가 된 것만 소문자로. 그대로 두면 첫 빈칸의 답이 드러난다. */
const choicesOf = ({ en }: Line): string[] =>
  blanksOf(en).map((text, index) =>
    index === 0 && /^\W*\[\[[A-Z][a-z]/.test(en) ? text[0].toLowerCase() + text.slice(1) : text);

/**
 * 고를 보기. 정답을 모두 넣고, 같은 편의 다른 빈칸에서 낱말 수가 비슷한 것을 골라 섞는다.
 * 짧은 편이라 모자라면 같은 책의 다른 편(more)에서 채운다.
 */
export function chipsOf(line: Line, lines: readonly Line[], random: Random, more: readonly Line[] = []): string[] {
  const answers = choicesOf(line);
  const size = (text: string) => text.split(" ").length;
  const taken = [...answers];
  const near = (from: readonly Line[]) => shuffle(from.flatMap(choicesOf), random)
    .map((text) => ({ text, far: Math.min(...answers.map((answer) => Math.abs(size(answer) - size(text)))) }))
    .sort((a, b) => a.far - b.far);
  const extra = Math.max(3, 4 - answers.length);
  for (const { text } of [...near(lines), ...near(more)]) {
    if (taken.length === answers.length + extra) break;
    if (!taken.some((each) => isSame(each, text))) taken.push(text);
  }
  return shuffle(taken, random);
}

export function toDictationEntry(
  { line, filled, correct, attempt, ms }: DictationAnswer, run: Run, now: number, id: string,
): LogEntry {
  return {
    ...run,
    log_id: id,
    answered_at: toKstIso(now),
    word_id: line.line_id,
    word: blanksOf(line.en).join(" / ").slice(0, MAX_WORD),
    q_type: "dictation",
    attempt,
    correct,
    user_answer: filled.some(Boolean) ? filled.join(" / ").replace(/\p{Cc}+/gu, " ").slice(0, MAX_ANSWER) : "",
    response_ms: Math.min(Math.max(ms, 0), MAX_RESPONSE_MS),
    grade: null,
    example_id: "",
  };
}
