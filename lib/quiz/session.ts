// 시험 한 번의 진행 (명세서 5.1). 모두 순수 함수라서 같은 씨앗과 같은 답이면 결과가 같다.
import type { Word } from "@/lib/words/rules";
import { createPool, isTypeable, judgeTyped, makeOptions, type Pool } from "./pool";
import { createRandom, pick, shuffle, type Random } from "./random";

export type QuestionType = "en2ko" | "ko2en" | "type";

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
}

export interface Question {
  /** 시험에서 몇 번째로 낸 문제인지 */
  number: number;
  word: Word;
  type: QuestionType;
  /** 쓰기면 비어 있다. */
  options: readonly Word[];
  /** 다시 나온 문제인가 */
  again: boolean;
}

export interface Session {
  pool: Pool;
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
  /** 기록하지 않고 다시 입력받을 때 알릴 이유 */
  notice: { reason: "other_word" | "not_english"; typed: string } | null;
  answers: readonly Answer[];
}

/** 첫 시도에 쓰기를 섞을지 정하는 비율. 기존 암기장과 같다. */
const TYPE_CHANCE = 0.25;
/** 틀린 단어와 다시 나올 때 사이에 끼는 문제 수 */
const MIN_GAP = 2;
const MAX_GAP = 4;
const SLOW_MS = { en2ko: 8_000, ko2en: 8_000, type: 15_000 } as const;

/** FSRS 등급 (명세서 6.1) */
export function gradeOf(type: QuestionType, correct: boolean, responseMs: number): 1 | 2 | 3 {
  if (!correct) return 1;
  return responseMs > SLOW_MS[type] ? 2 : 3;
}

function pickType(word: Word, last: QuestionType | undefined, random: Random): QuestionType {
  const types: QuestionType[] = ["en2ko", "ko2en"];
  if (isTypeable(word) && (last || random.next() < TYPE_CHANCE)) types.push("type", "type");
  return pick(types.filter((type) => type !== last), random);
}

/** 줄의 맨 앞 단어로 문제를 만든다. 줄이 비었으면 끝난다. */
function ask(session: Session): Session {
  const [item, ...queue] = session.queue;
  if (!item) return { ...session, question: null, phase: "done", notice: null };
  const random = createRandom(session.seed);
  const { word } = item;
  const last = session.answers.findLast(({ word_id }) => word_id === word.word_id)?.q_type;
  const type = pickType(word, last, random);
  const options = type === "type" ? [] : makeOptions(session.pool, word, random);
  const number = session.answers.length + 1;
  return {
    ...session,
    seed: random.seed(),
    queue,
    question: { number, word, type, options, again: last !== undefined },
    phase: "ask",
    notice: null,
  };
}

/**
 * chosen에서 count개를 골라 시작한다. 0이면 모두 낸다. order가 given이면 넘긴 순서대로 낸다.
 * words는 보기를 고르고 뜻이 같은 단어를 찾는 데 쓰는 전체 단어장이다.
 */
export function startSession(
  words: readonly Word[],
  chosen: readonly Word[],
  count: number,
  seed: number,
  order: "mixed" | "given" = "mixed",
): Session {
  const random = createRandom(seed);
  const usable = chosen.filter(({ archived }) => !archived);
  const mixed = order === "mixed" ? shuffle(usable, random) : usable;
  const queue = (count > 0 ? mixed.slice(0, count) : mixed).map((word) => ({ word, missedAt: null }));
  return ask({
    pool: createPool(words, chosen),
    seed: random.seed(),
    total: queue.length,
    round: 1,
    roundStart: 0,
    queue,
    question: null,
    phase: "done",
    notice: null,
    answers: [],
  });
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

function record(session: Session, correct: boolean, userAnswer: string, responseMs: number): Session {
  const { word, type } = session.question!;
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
      grade: attempt === 1 ? gradeOf(type, correct, response_ms) : null,
    },
  ];
  if (correct) return { ...session, answers, phase: "right", notice: null };
  const random = createRandom(session.seed);
  const item = { word, missedAt: answers.length };
  const queue = putBack(session.queue, item, answers.length, random);
  return { ...session, seed: random.seed(), answers, queue, phase: "wrong", notice: null };
}

/** 보기를 고른다. 이미 답했으면 아무 일도 없다. */
export function choose(session: Session, index: number, responseMs: number): Session {
  const { question, phase } = session;
  const option = question?.options[index];
  if (phase !== "ask" || !question || !option) return session;
  const text = question.type === "en2ko" ? option.meaning : option.word;
  return record(session, option.word_id === question.word.word_id, text, responseMs);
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
    queue: shuffle(missed, random).map(({ word }) => ({ word, missedAt: null })),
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
