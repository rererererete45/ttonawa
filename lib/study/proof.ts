// 오늘 본 단어를 정말 외웠는지 기록으로 가린다 (명세서 6.3). 맞혔다고 외운 것으로 보지 않는다.
import { isKana } from "@/lib/japanese/rules";
import { languageOfId } from "@/lib/languages";
import { isAboutWord, JAPANESE_TYPES, parseAnsweredAt, type LogEntry } from "@/lib/logs/rules";
import { isPrompt, type QuestionType } from "@/lib/quiz/session";
import { kstDay } from "@/lib/time";
import { TOO_HARD } from "./config";
import type { History } from "./history";

/** 오늘 봤지만 외운 것으로 보기에 이른 단어 */
export interface Doubt {
  /** 마지막으로 물은 유형. 다음에는 다른 유형으로 묻는다. */
  type: QuestionType;
  /** 마지막으로 답한 시각(밀리초) */
  time: number;
  /** 일본어 낱말인데 아직 읽기를 맞히지 못했는가. 다음에는 읽기부터 묻는다. */
  unread: boolean;
}

export interface Proof {
  /** 오늘 외운 것이 확인된 단어 */
  memorized: ReadonlySet<string>;
  /** 더 확인할 단어 */
  doubts: ReadonlyMap<string, Doubt>;
  /** 오늘 너무 많이 틀려 내일로 넘긴 단어 */
  later: ReadonlySet<string>;
}
export const NO_PROOF: Proof = { memorized: new Set(), doubts: new Map(), later: new Set() };

interface Seen {
  id: string;
  type: QuestionType;
  time: number;
  session: string;
  correct: boolean;
  /** 맞혔고, 겨우 떠올린 것도 아니다. */
  isSure: boolean;
  grade: number | null;
}

const TYPES: ReadonlySet<string> = new Set<QuestionType>(["en2ko", "ko2en", "hear", "type", ...JAPANESE_TYPES]);

/**
 * 오늘의 답을 푼 순서대로 놓고 본다.
 * - 전에 공부한 단어는 하루 넘게 지나 바로 떠올렸으면 외운 것이다.
 * - 처음 보는 단어는 보자마자 알았거나(등급 4), 서로 다른 유형으로 두 번 맞혀야 한다.
 * - 한 번이라도 틀렸으면 그 뒤로 두 번 넘게 맞히고, 마지막은 틀린 시험이 아닌 다음 시험에서 맞혀야 한다.
 *   방금 본 답을 옮긴 것이 아니라 시간이 지나고도 떠올렸다는 뜻이다.
 * - 일본어는 뜻을 알아도 읽지 못하면 외운 것이 아니다. 처음 보거나 틀린 낱말은 읽기를 맞힌 적이 있어야 한다.
 */
function isMemorized(answers: readonly Seen[], isNew: boolean, unread: boolean): boolean {
  if (unread) return false;
  const lastMiss = answers.findLastIndex(({ correct }) => !correct);
  const since = answers.slice(lastMiss + 1);
  const sure = since.filter(({ isSure }) => isSure);
  if (sure.length === 0) return false;
  if (lastMiss >= 0) {
    return since.length >= 2 && sure.some(({ session }) => session !== answers[lastMiss].session);
  }
  if (!isNew) return true;
  return answers[0].grade === 4 || (since.length >= 2 && new Set(since.map(({ type }) => type)).size >= 2);
}

/** 처음 보는 낱말이면 오늘, 틀린 낱말이면 마지막으로 틀린 뒤에 읽기를 맞힌 적이 없는가. 가나로만 쓰면 묻지 않는다. */
function isUnread(id: string, word: string, answers: readonly Seen[], isNew: boolean): boolean {
  if (languageOfId(id) !== "ja" || isKana(word)) return false;
  const lastMiss = answers.findLastIndex(({ correct }) => !correct);
  return (isNew || lastMiss >= 0) && !answers.slice(lastMiss + 1).some(({ type }) => type === "ja_read");
}

/** history에 있는 언어의 단어만 본다. */
export function proofOn(entries: readonly LogEntry[], history: History, today: string): Proof {
  const byWord = new Map<string, Seen[]>();
  const ids = new Set<string>();
  for (const entry of entries) {
    // 시각은 한국 시간으로 적는다. 만 줄이 넘을 수 있어 글자만 보고 먼저 거른다.
    if (!entry.answered_at.startsWith(today) || !isAboutWord(entry) || !TYPES.has(entry.q_type) || ids.has(entry.log_id)) continue;
    if (!history.has(entry.word_id)) continue;
    const time = parseAnsweredAt(entry.answered_at);
    if (time === null || kstDay(time) !== today) continue;
    ids.add(entry.log_id);
    const type = entry.q_type as QuestionType;
    // 철자를 못 쓴 것은 뜻을 잊은 것이 아니다.
    if (type === "type" && !entry.correct) continue;
    const seen = {
      id: entry.log_id, type, time, session: entry.session_id, correct: entry.correct, grade: entry.grade,
      isSure: entry.correct && isPrompt(type, entry.response_ms),
    };
    const list = byWord.get(entry.word_id);
    if (list) list.push(seen);
    else byWord.set(entry.word_id, [seen]);
  }

  const memorized = new Set<string>();
  const doubts = new Map<string, Doubt>();
  const later = new Set<string>();
  for (const [id, answers] of byWord) {
    // 시각이 같아도 기기마다 같은 결과가 나오게 log_id로 순서를 정한다.
    answers.sort((a, b) => a.time - b.time || (a.id < b.id ? -1 : 1));
    const isNew = !history.get(id)?.tries.some(({ day }) => day < today);
    const { type, time } = answers.at(-1)!;
    const unread = isUnread(id, history.get(id)!.word, answers, isNew);
    if (isMemorized(answers, isNew, unread)) memorized.add(id);
    else if (answers.filter(({ correct }) => !correct).length >= TOO_HARD) later.add(id);
    else doubts.set(id, { type, time, unread });
  }
  return { memorized, doubts, later };
}
