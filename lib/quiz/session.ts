// 시험 한 번의 진행 (명세서 5.1). 모두 순수 함수라서 같은 씨앗과 같은 답이면 결과가 같다.
import type { JAPANESE_TYPES } from "@/lib/logs/rules";
import type { Word } from "@/lib/words/rules";
import { KNOWN_MS, RECALLED_MS } from "@/lib/study/config";
import { createPool, isTypeable, judgeTyped, makeOptions, makeTrap, type Pool } from "./pool";
import { createRandom, pick, shuffle, type Random } from "./random";

/**
 * 일본어 문제. 차례로 읽기 고르기, 뜻 고르기, 뜻을 보고 낱말 고르기, 읽기를 보고 한자 고르기,
 * 소리만 듣고 뜻 고르기다 (명세서 5.9).
 */
export type JapaneseType = (typeof JAPANESE_TYPES)[number];
/** hear는 소리만 듣고 뜻을 고르는 문제다. */
export type QuestionType = "en2ko" | "ko2en" | "hear" | "type" | JapaneseType;

/** 소리만 듣고 답하는 문제인가 */
export const isHeard = (type: QuestionType): boolean => type === "hear" || type === "ja_hear";

/** 보기에 적는 글. 기록의 user_answer에도 이대로 남는다. */
export function optionText(type: QuestionType, word: Word): string {
  switch (type) {
    case "ja_read": return word.ja!.reading;
    case "ko2en": case "ko2ja": case "ja_write": return word.word;
    default: return word.meaning;
  }
}

/** 처음 보는 단어 / 배우는 중(기억이 1주를 못 버팀) / 익힌 단어 */
export type Stage = "new" | "learning" | "known";

/** 단어마다 알맞은 문제를 내는 데 쓰는 것. 모두 시작할 때의 값을 끝까지 쓴다. */
export interface Coach {
  stageOf: (id: string) => Stage;
  /** 전에 이 단어 대신 골랐던 단어들. 최근 것부터 */
  confusedWith: (id: string) => readonly string[];
  /** 오늘 봤지만 외웠는지 더 확인할 단어면 마지막으로 물은 유형, 아니면 null */
  checking: (id: string) => QuestionType | null;
  /** 오늘 아직 읽기를 떠올리지 못한 일본어 낱말인가 */
  unread: (id: string) => boolean;
  /** 읽기 문제에서 잘못 골랐던 읽기들. 최근 것부터 */
  misread: (id: string) => readonly string[];
}
export const NO_COACH: Coach = {
  stageOf: () => "learning", confusedWith: () => [], checking: () => null, unread: () => false, misread: () => [],
};

/** 섞어 낼 문제. 소리는 이어폰이 있을 때만, 쓰기는 원할 때만 켠다. 푸는 중에도 바꿀 수 있다. */
export interface Extras {
  hear: boolean;
  type: boolean;
  /** 보기를 가리고 먼저 떠올리게 한다. 보기를 보고 짐작해서 맞히지 못하게 하려는 것이다. */
  recall: boolean;
}
export const NO_EXTRAS: Extras = { hear: false, type: false, recall: false };

/** 유형을 고를 때 보는 것 */
export interface Asking {
  word: Word;
  stage: Stage;
  extras: Extras;
  /** 이 시험에서 이 단어에 한 답. 처음 나왔으면 비어 있다. */
  said: readonly Answer[];
  /** 오늘 앞의 시험에서 마지막으로 물은 유형. 확인하는 문제가 아니면 null */
  checking: QuestionType | null;
  unread: boolean;
}

/** 언어마다 다른 것. 언제 다시 내고 무엇을 외운 것으로 볼지는 같다. */
export interface Course {
  pickType: (asking: Asking, random: Random) => QuestionType;
  options: (pool: Pool, word: Word, type: QuestionType, random: Random, coach: Coach) => readonly Word[];
  /** 정답이 없는 보기. 만들 수 없으면 null */
  trap: (pool: Pool, word: Word, type: QuestionType, random: Random, coach: Coach) => readonly Word[] | null;
}

/** 정답이 보기에 없다고 답할 때 choose에 넘기는 자리와, 기록에 적는 글 */
export const NONE = -1;
export const NONE_TEXT = "보기에 없어요";

/** 답 하나. 열 이름은 명세서 8장의 logs와 같다. */
export interface Answer {
  word_id: string;
  q_type: QuestionType;
  /** 이 시험에서 이 단어를 몇 번째로 답한 것인지. 1이 첫 시도 */
  attempt: number;
  correct: boolean;
  user_answer: string;
  response_ms: number;
  /** 1~4. 첫 시도만 적는다. */
  grade: number | null;
}

/** 줄에 서 있는 단어 */
interface Item {
  word: Word;
  /** 틀려서 다시 나올 단어면, 틀렸을 때까지 낸 문제 수 */
  missedAt: number | null;
  /** 몇 번 더 맞혀야 끝나는가 */
  needs: number;
  /** 맞혔지만 미덥지 않아 한 번 더 내기로 했는가. 두 번 미루지는 않는다. */
  doubted?: true;
}

export interface Question {
  /** 시험에서 몇 번째로 낸 문제인지 */
  number: number;
  word: Word;
  type: QuestionType;
  /** 쓰기면 비어 있다. */
  options: readonly Word[];
  /** 정답이 보기에 없는가. 떠올리지 않고 그럴듯한 것을 고르면 틀린다. */
  isTrap: boolean;
  /** 다시 나온 문제인가 */
  again: boolean;
  /** 처음 보는 단어인가 */
  isNew: boolean;
  /** 오늘 앞에서 본 단어를 외웠는지 확인하는 문제인가 */
  isCheck: boolean;
  /** 이번에 맞히면 몇 번을 더 맞혀야 하는가 */
  needs: number;
  doubted: boolean;
}

export interface Session {
  pool: Pool;
  course: Course;
  coach: Coach;
  extras: Extras;
  seed: number;
  /** 처음 고른 단어 수 */
  total: number;
  /** 1이 처음. "틀린 것만 다시"를 누를 때마다 늘어난다. */
  round: number;
  /** 이번 차례가 시작됐을 때의 answers 길이 */
  roundStart: number;
  queue: readonly Item[];
  /** 끝나면 null */
  question: Question | null;
  phase: "ask" | "right" | "wrong" | "done";
  /** 떠올리는 데 걸린 시간. 보기를 아직 가리고 있으면 null, 처음부터 보였으면 0이다. */
  recalledMs: number | null;
  /** 기록하지 않고 다시 입력받을 때 알릴 이유 */
  notice: { reason: "other_word" | "not_english"; typed: string } | null;
  answers: readonly Answer[];
}

/** 틀린 단어와 다시 나올 때 사이에 끼는 문제 수 */
const MIN_GAP = 2;
const MAX_GAP = 4;
/** 틀린 단어는 이만큼 맞혀야 끝난다. 한 번은 방금 본 답을 옮긴 것일 수 있다. */
const NEEDS = 2;
/** 이만큼 틀린 단어는 한 번만 맞혀도 끝낸다. 한자리에서 더 붙들기보다 내일 다시 보는 편이 낫다. */
const TIRED = 3;
/** 다시 맞힌 단어를 한 번 더 확인할 때까지 끼는 문제 수. 남은 문제가 CHECK_LEAST보다 적으면 확인하지 않는다. */
const CHECK_GAP = { from: 6, to: 9 } as const;
const CHECK_LEAST = 3;
/** 정답이 보기에 없는 문제의 비율. 처음 보는 단어와 방금 틀린 단어에는 내지 않는다. */
const TRAP_RATE = 1 / 6;

/** 맞혔어도 이보다 오래 걸렸으면 겨우 떠올린 것이다. 시험에서는 읽는 속도로 떠올라야 한다. */
export const SLOW_MS: Record<QuestionType, number> = {
  en2ko: 7_000, ko2en: 8_000, hear: 8_000, type: 15_000,
  ja_read: 8_000, ja2ko: 7_000, ko2ja: 8_000, ja_write: 8_000, ja_hear: 8_000,
};

/** 겨우가 아니라 바로 떠올려 맞혔는가 */
export const isPrompt = (type: QuestionType, responseMs: number): boolean => responseMs <= SLOW_MS[type];

/**
 * FSRS 등급 (명세서 6.1). 처음 보자마자 맞힌 단어는 이미 알던 것이라 4다.
 * 보기를 가리고 냈으면 고른 시간이 아니라 떠올린 시간(recalledMs)으로 본다.
 */
export function gradeOf(
  type: QuestionType, correct: boolean, responseMs: number, isNew = false, recalledMs = 0,
): 1 | 2 | 3 | 4 {
  if (!correct) return 1;
  const isInstant = recalledMs > 0 ? recalledMs <= RECALLED_MS : responseMs <= KNOWN_MS;
  if (isNew && type !== "type" && isInstant && isPrompt(type, responseMs)) return 4;
  return isPrompt(type, responseMs) ? 3 : 2;
}

/**
 * 기억의 단계마다 섞는 비율. 처음에는 뜻을 아는지부터 보고, 익을수록 떠올리기 어려운 쪽으로 옮긴다.
 * 쓰기는 익힌 단어에만 낸다. 뜻도 모르는 단어의 철자부터 외우지 않게 한다.
 */
const MIX = {
  new: { en2ko: 1, ko2en: 0, hear: 0, type: 0 },
  learning: { en2ko: 1, ko2en: 1, hear: 1, type: 0 },
  known: { en2ko: 1, ko2en: 2, hear: 2, type: 1 },
} as const satisfies Record<Stage, Partial<Record<QuestionType, number>>>;

/** 비율대로 하나를 뽑는다. */
export function pickFrom(mix: Partial<Record<QuestionType, number>>, random: Random): QuestionType {
  return pick(Object.entries(mix).flatMap(([type, share]) => Array.from({ length: share }, () => type as QuestionType)), random);
}

export const ENGLISH: Course = {
  pickType({ word, stage, extras, said, checking }, random) {
    // 앞에서 뜻을 골랐으면 이번에는 단어를 고르게 한다. 양쪽으로 떠올라야 외운 것이다.
    const last = said.at(-1)?.q_type ?? checking;
    // 다시 나온 단어는 아는 단계와 관계없이 고르기로, 앞에서와 다른 모양으로 낸다.
    const mix: Partial<Record<QuestionType, number>> = { ...MIX[last ? "learning" : stage] };
    if (last) delete mix[last];
    if (!extras.hear) delete mix.hear;
    if (!extras.type || !isTypeable(word)) delete mix.type;
    return pickFrom(mix, random);
  },
  options: (pool, word, type, random, coach) =>
    type === "type" ? [] : makeOptions(pool, word, random, coach.confusedWith(word.word_id)),
  trap: (pool, word, _type, random, coach) => makeTrap(pool, word, random, coach.confusedWith(word.word_id)),
};

/** 줄의 맨 앞 단어로 문제를 만든다. 줄이 비었으면 끝난다. */
function ask(session: Session): Session {
  const [item, ...queue] = session.queue;
  if (!item) return { ...session, question: null, phase: "done", notice: null, recalledMs: 0 };
  const random = createRandom(session.seed);
  const { word, needs, missedAt, doubted = false } = item;
  const { pool, course, coach, extras } = session;
  const said = session.answers.filter(({ word_id }) => word_id === word.word_id);
  const checking = coach.checking(word.word_id);
  const stage = coach.stageOf(word.word_id);
  const again = said.length > 0;
  const isNew = stage === "new" && !again;
  const type = course.pickType({ word, stage, extras, said, checking, unread: coach.unread(word.word_id) }, random);
  const canHide = extras.recall && type !== "type";
  const trap = canHide && !isNew && missedAt === null && random.next() < TRAP_RATE
    ? course.trap(pool, word, type, random, coach)
    : null;
  const options = trap ?? course.options(pool, word, type, random, coach);
  const number = session.answers.length + 1;
  return {
    ...session,
    seed: random.seed(),
    queue,
    question: {
      number, word, type, options, isTrap: trap !== null, again, isNew,
      isCheck: !again && checking !== null, needs, doubted,
    },
    phase: "ask",
    recalledMs: canHide ? null : 0,
    notice: null,
  };
}

/**
 * chosen을 넘긴 순서대로 낸다. mixed면 섞는다.
 * words는 보기를 고르고 뜻이 같은 단어를 찾는 데 쓰는 전체 단어장이다.
 */
export function startSession(
  words: readonly Word[],
  chosen: readonly Word[],
  seed: number,
  { order = "mixed", course = ENGLISH, coach = NO_COACH, extras = NO_EXTRAS }: {
    order?: "mixed" | "given"; course?: Course; coach?: Coach; extras?: Extras;
  } = {},
): Session {
  const random = createRandom(seed);
  const usable = chosen.filter(({ archived }) => !archived);
  const queue = (order === "mixed" ? shuffle(usable, random) : usable).map((word) => ({ word, missedAt: null, needs: 1 }));
  return ask({
    pool: createPool(words, chosen),
    course,
    coach,
    extras,
    seed: random.seed(),
    total: queue.length,
    round: 1,
    roundStart: 0,
    queue,
    question: null,
    phase: "done",
    recalledMs: 0,
    notice: null,
    answers: [],
  });
}

/** 떠올렸다고 하면 보기를 보인다. */
export function reveal(session: Session, recalledMs: number): Session {
  if (session.phase !== "ask" || session.recalledMs !== null) return session;
  return { ...session, recalledMs: Math.max(1, Math.round(recalledMs)) };
}

/** 푸는 중에 소리를 켜거나 끈다. 듣는 문제가 나와 있을 때 끄면 그 문제는 글로 바꿔 낸다. */
export function setExtras(session: Session, extras: Extras): Session {
  const { question, phase } = session;
  const muted = question && isHeard(question.type) && phase === "ask" && !extras.hear;
  return {
    ...session, extras,
    question: muted ? { ...question, type: question.type === "hear" ? "en2ko" : "ja2ko" } : question,
  };
}

/**
 * 틀린 단어를 2~4문제 뒤에 넣는다. 이미 기다리는 단어가 밀려서
 * 4문제보다 늦어지는 자리는 피한다. 남은 문제가 모자라면 맨 뒤에 넣는다.
 */
function putBack(queue: readonly Item[], item: Item, asked: number, random: Random): Item[] {
  const gaps = Array.from({ length: MAX_GAP - MIN_GAP + 1 }, (_, index) => MIN_GAP + index);
  const allowed = gaps.filter((gap) =>
    queue.every(
      ({ missedAt }, index) =>
        missedAt === null || index < gap || asked - missedAt + index + 1 <= MAX_GAP,
    ),
  );
  const at = Math.min(queue.length, pick(allowed, random));
  return [...queue.slice(0, at), item, ...queue.slice(at)];
}

/** 다시 맞힌 단어를 한참 뒤에 한 번 더 낸다. 곧 다시 나와야 할 단어를 밀지 않게 그 뒤에 넣는다. */
function checkLater(queue: readonly Item[], item: Item, random: Random): Item[] {
  const gaps = Array.from({ length: CHECK_GAP.to - CHECK_GAP.from + 1 }, (_, index) => CHECK_GAP.from + index);
  const waiting = queue.findLastIndex(({ missedAt }) => missedAt !== null) + 1;
  const at = Math.min(queue.length, Math.max(waiting, pick(gaps, random)));
  return [...queue.slice(0, at), item, ...queue.slice(at)];
}

function record(session: Session, correct: boolean, userAnswer: string, responseMs: number): Session {
  const { word, type, isNew, needs, doubted } = session.question!;
  const attempt = attemptsOf(session, word.word_id) + 1;
  // 등급은 기록에 적힌 시간으로 매긴다. 기록만 보고 다시 계산해도 같아야 한다.
  const response_ms = Math.round(responseMs);
  const answers = [
    ...session.answers,
    {
      word_id: word.word_id,
      q_type: type,
      attempt,
      correct,
      user_answer: userAnswer,
      response_ms,
      grade: attempt === 1 ? gradeOf(type, correct, response_ms, isNew, session.recalledMs ?? 0) : null,
    },
  ];
  const random = createRandom(session.seed);
  if (correct) {
    // 처음 보는 단어를 곧바로가 아니라 한참 만에 맞혔거나, 겨우 떠올렸으면 외운 것인지 알 수 없다.
    const doubt = !doubted && type !== "type" && (isNew ? answers.at(-1)!.grade !== 4 : !isPrompt(type, response_ms));
    const left = needs > 1 ? needs - 1 : doubt ? 1 : 0;
    if (left === 0 || session.queue.length < CHECK_LEAST) return { ...session, answers, phase: "right", notice: null };
    const item: Item = { word, missedAt: null, needs: left, ...((doubted || needs <= 1) && { doubted: true }) };
    const queue = checkLater(session.queue, item, random);
    return { ...session, seed: random.seed(), answers, queue, phase: "right", notice: null };
  }
  const misses = answers.filter(({ word_id, correct: right }) => word_id === word.word_id && !right).length;
  const item = { word, missedAt: answers.length, needs: misses >= TIRED ? 1 : NEEDS };
  const queue = putBack(session.queue, item, answers.length, random);
  return { ...session, seed: random.seed(), answers, queue, phase: "wrong", notice: null };
}

/** 보기를 고른다. NONE은 정답이 보기에 없다는 답이다. 이미 답했으면 아무 일도 없다. */
export function choose(session: Session, index: number, responseMs: number): Session {
  const { question, phase, recalledMs } = session;
  // 가린 보기는 고를 수 없다.
  if (phase !== "ask" || !question || recalledMs === null) return session;
  if (index === NONE && recalledMs > 0) return record(session, question.isTrap, NONE_TEXT, responseMs);
  const option = question.options[index];
  if (!option) return session;
  return record(session, option.word_id === question.word.word_id, optionText(question.type, option), responseMs);
}

/** 쓰기의 답을 낸다. 뜻이 같은 다른 단어이거나 영어가 아니면 기록하지 않고 다시 받는다. */
export function submitTyped(session: Session, typed: string, responseMs: number): Session {
  const { question, phase, pool } = session;
  const text = typed.trim();
  if (phase !== "ask" || question?.type !== "type" || text === "") return session;
  const verdict = judgeTyped(pool, question.word, text);
  if (verdict === "other_word" || verdict === "not_english") {
    return { ...session, notice: { reason: verdict, typed: text } };
  }
  return record(session, verdict === "right", text, responseMs);
}

/** 모르겠다고 넘어간다. 오답으로 센다. 찍어서 맞힌 답이 외운 것으로 남지 않게 고르기에서도 쓴다. */
export function giveUp(session: Session, responseMs: number): Session {
  if (session.phase !== "ask") return session;
  return record(session, false, "", responseMs);
}

/** 답을 본 뒤 다음 문제로 간다. */
export function goOn(session: Session): Session {
  return session.phase === "right" || session.phase === "wrong" ? ask(session) : session;
}

/** 이번 차례에 틀린 단어만 같은 시험에서 이어 푼다. 시도 횟수도 이어서 센다. */
export function retryMissed(session: Session): Session {
  const missed = missedWords(session, session.roundStart);
  if (session.phase !== "done" || missed.length === 0) return session;
  const random = createRandom(session.seed);
  return ask({
    ...session,
    seed: random.seed(),
    round: session.round + 1,
    roundStart: session.answers.length,
    queue: shuffle(missed, random).map(({ word }) => ({ word, missedAt: null, needs: 1 })),
  });
}

function attemptsOf({ answers }: Session, id: string): number {
  return answers.filter(({ word_id }) => word_id === id).length;
}

/** 한 번에 맞힌 단어 수. 이어 풀어도 첫 시도만 센다. */
export const countFirstTry = ({ answers }: Session): number =>
  answers.filter(({ attempt, correct }) => attempt === 1 && correct).length;

/** 틀린 단어와 틀린 횟수. 많이 틀린 순 */
export function missedWords({ answers, pool }: Session, from = 0): { word: Word; count: number }[] {
  const counts = new Map<string, number>();
  for (const { word_id, correct } of answers.slice(from)) {
    if (!correct) counts.set(word_id, (counts.get(word_id) ?? 0) + 1);
  }
  return [...counts]
    .map(([id, count]) => ({ word: pool.entries.get(id)!.word, count }))
    .sort((a, b) => b.count - a.count);
}
