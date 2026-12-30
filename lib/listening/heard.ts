// 토익 듣기의 문제 풀이 (명세서 5.8). 모두 순수 함수다.
import type { Run } from "@/lib/logs/entry";
import { MAX_RESPONSE_MS, MAX_WORD, type LogEntry } from "@/lib/logs/rules";
import { LETTERS } from "@/lib/practice/rules";
import { practiceHistoryOf, type PracticeHistory } from "@/lib/practice/history";
import { createRandom, shuffle, type Random } from "@/lib/quiz/random";
import { toKstIso } from "@/lib/time";
import { isRight, toeicPartOf, type Article, type ListenQuestion, type ToeicPart } from "./rules";

/** 하나씩 듣고 푸는 문제. Part 1은 문장 하나의 뜻을, Part 2는 이어질 말을 고른다. */
export interface HeardItem {
  article: Article;
  part: 1 | 2;
  line_id: string;
  /** 틀 줄들. 자리로 적는다. */
  from: number;
  to: number;
  /** Part 1의 뜻들. Part 2의 보기는 소리로만 나오므로 비어 있다. */
  options: readonly string[];
  /** 문장 여럿을 듣고 맞는 것을 고르는 Part 1이면 사진 대신 보여 줄 장면, 아니면 빈 글 */
  scene: string;
  answer: number;
  /** answer가 아닌 다른 정답 */
  also: readonly number[];
  note: string;
  /** 틀렸을 때 대신 다시 낼 문제. 같은 네 문장을 또 들려주면 답의 글자를 외우므로, 그 문장만 듣고 뜻을 고르게 한다. */
  again?: HeardItem;
}

const OPTIONS = 4;

/**
 * Part 1은 사진이 없으므로 들은 문장의 뜻을 고른다. 틀린 보기는 같은 사진의 다른 문장에서 가져온다.
 * 같은 사람과 물건이 나오고 동작만 다르므로, 동사를 제대로 들어야 맞힐 수 있다.
 */
function meaningsOf(article: Article, random: Random): HeardItem[] {
  const { lines } = article;
  // 보기 A가 나올 때마다 새 사진이다. 사진이 나뉘지 않는 편에서는 가까운 문장부터 가져온다.
  let photo = 0;
  const photos = lines.map(({ role }) => (role === "A" ? ++photo : photo));
  return lines.flatMap((line, index) => {
    if (!line.ko) return [];
    const near = lines
      .map(({ ko }, at) => ({ ko, far: Math.abs(at - index) + (photos[at] === photos[index] ? 0 : lines.length) }))
      .filter(({ ko, far }) => ko && far > 0 && ko !== line.ko)
      .sort((a, b) => a.far - b.far);
    const others = [...new Set(near.map(({ ko }) => ko))].slice(0, OPTIONS - 1);
    if (others.length < OPTIONS - 1) return [];
    const options = shuffle([line.ko, ...others], random);
    return [{
      article, part: 1 as const, line_id: line.line_id, from: index, to: index,
      options, scene: "", answer: options.indexOf(line.ko), also: [], note: "",
    }];
  });
}

/**
 * 실제 시험의 Part 1처럼 한 사진에 딸린 문장(보기 A부터 셋이나 넷)을 모두 듣고 하나를 고르는 문제. 음원에는 사진이
 * 없어서 장면을 글로 알려 준다. 어느 문장이든 그 뜻을 장면으로 내면 문제가 되므로 사진 하나에서 네 문제가 나온다.
 */
export function scenesOf(article: Article): HeardItem[] {
  const { lines } = article;
  return lines.flatMap(({ role }, from) => {
    if (role !== "A") return [];
    const end = lines.findIndex((line, at) => at > from && line.role !== LETTERS[at - from]);
    const to = (end < 0 ? lines.length : end) - 1;
    if (to - from < 2) return [];
    const options = lines.slice(from, to + 1).map(({ ko }) => ko);
    return options.flatMap((scene, answer) =>
      // 뜻이 똑같은 문장이 둘이면 답도 둘이라 내지 않는다.
      scene && options.indexOf(scene) === options.lastIndexOf(scene)
        ? [{ article, part: 1 as const, line_id: lines[from + answer].line_id, from, to, options, scene, answer, also: [], note: "" }]
        : []);
  });
}

function responsesOf(article: Article): HeardItem[] {
  return article.questions.flatMap(({ line_id, answer, also, note }) => {
    const from = article.lines.findIndex((line) => line.line_id === line_id);
    const next = article.lines.findIndex(({ role }, at) => at > from && role === "Q");
    const to = (next < 0 ? article.lines.length : next) - 1;
    // 보기 셋이 모두 있어야 풀 수 있다.
    return to - from === 3 ? [{ article, part: 2 as const, line_id, from, to, options: [], scene: "", answer, also, note }] : [];
  });
}

/** 하나씩 푸는 문제들. Part 3과 4는 세 문제가 한 벌이라 따로 낸다. */
export function itemsOf(article: Article, random: Random): HeardItem[] {
  const part = toeicPartOf(article);
  return part === 1 ? meaningsOf(article, random) : part === 2 ? responsesOf(article) : [];
}

/** 정한 문장이나 물음 하나로 낸 문제. 사진에 딸린 문장이면 시험처럼 여럿을 듣고 고르게 한다. */
export function itemOf(article: Article, line_id: string, random: Random): HeardItem | null {
  const isIt = (item: HeardItem) => item.line_id === line_id;
  const single = itemsOf(article, random).find(isIt);
  const scene = toeicPartOf(article) === 1 ? scenesOf(article).find(isIt) : undefined;
  return scene ? { ...scene, ...(single && { again: single }) } : single ?? null;
}

/** 편의 내용을 알려 주는 부제목. Part 3과 4는 무슨 이야기인지가 곧 답이라, 한 번 풀기 전에는 감춘다. */
export const subjectOf = (article: Article, heard: PracticeHistory): string =>
  (toeicPartOf(article) ?? 0) < 3 || article.questions.some(({ line_id }) => heard.has(line_id)) ? article.title_ko : "";

/** 그 편에서 풀 수 있는 문제의 번호들 */
export function heardIdsOf(article: Article): string[] {
  const part = toeicPartOf(article);
  if (part === null) return [];
  if (part === 1) return meaningsOf(article, createRandom(1)).map(({ line_id }) => line_id);
  return part === 2 ? responsesOf(article).map(({ line_id }) => line_id) : article.questions.map(({ line_id }) => line_id);
}

export interface HeardAnswer {
  item: HeardItem;
  /** 고른 보기. 모르겠다고 했으면 null */
  picked: number | null;
  correct: boolean;
  /** 이번에 이 문제를 몇 번째로 푼 것인지 */
  attempt: number;
  ms: number;
}

export interface HeardRound {
  total: number;
  queue: readonly HeardItem[];
  phase: "ask" | "answered" | "done";
  answers: readonly HeardAnswer[];
}

/** Part 1에서 틀린 문장은 이만큼 뒤에 다시 낸다. */
const GAP = 3;

export const startHeard = (queue: readonly HeardItem[]): HeardRound => ({
  total: queue.length, queue, phase: queue.length > 0 ? "ask" : "done", answers: [],
});

export function answerHeard(round: HeardRound, picked: number | null, ms: number): HeardRound {
  const [item] = round.queue;
  if (round.phase !== "ask" || !item) return round;
  const attempt = round.answers.filter(({ item: { line_id } }) => line_id === item.line_id).length + 1;
  return {
    ...round, phase: "answered",
    answers: [...round.answers, { item, picked, correct: isRight(item, picked), attempt, ms: Math.round(ms) }],
  };
}

/**
 * Part 1에서 틀린 문장은 몇 문제 뒤에 또 낸다. 동작과 소리를 짝지어 외우는 일이기 때문이다.
 * Part 2는 다시 내지 않는다. 바로 또 풀면 소리가 아니라 답의 글자를 외운다. 며칠 뒤에 다시 풀게 한다.
 */
export function nextHeard(round: HeardRound): HeardRound {
  if (round.phase !== "answered") return round;
  const [item, ...rest] = round.queue;
  const isAgain = item.part === 1 && !round.answers.at(-1)!.correct;
  const queue = isAgain ? [...rest.slice(0, GAP), item.again ?? item, ...rest.slice(GAP)] : rest;
  return { ...round, queue, phase: queue.length > 0 ? "ask" : "done" };
}

/** 하루에 풀 듣기 문제 수. 20분쯤 걸린다. 받아쓰기한 문장도 함께 센다. */
export const HEARD_GOAL = 16;

/** 다시 풀 때가 된 문제인가. 간격은 실전 문제와 같다(RETRY_DAYS). */
export const isDue = (heard: PracticeHistory, line_id: string, today: string): boolean => {
  const due = heard.get(line_id)?.retry?.due;
  return due !== undefined && due <= today;
};

/** 로그 한 줄. 시험의 나머지 칸은 run에 있다. */
export function toHeardEntry(
  answer: { part: ToeicPart; line_id: string; right: string; picked: string; correct: boolean; attempt: number; ms: number },
  run: Run, now: number, id: string,
): LogEntry {
  const { part, line_id, right, picked, correct, attempt, ms } = answer;
  return {
    ...run, log_id: id, answered_at: toKstIso(now), word_id: line_id, word: right.slice(0, MAX_WORD),
    q_type: `part${part}`, attempt, correct, user_answer: picked.slice(0, MAX_WORD),
    response_ms: Math.min(Math.max(Math.round(ms), 0), MAX_RESPONSE_MS), grade: null, example_id: "",
  };
}

export function heardEntry({ item, picked, correct, attempt, ms }: HeardAnswer, run: Run, now: number, id: string): LogEntry {
  const name = (at: number | null) => (at === null ? "" : item.part === 1 ? item.options[at] : LETTERS[at]);
  return toHeardEntry(
    { part: item.part, line_id: item.line_id, right: [item.answer, ...item.also].map(name).join(", "), picked: name(picked), correct, attempt, ms }, run, now, id,
  );
}

/** Part 3과 4의 한 벌에서 고른 답. 채점은 한꺼번에 한다. */
export type Picks = readonly (number | null)[];
export function setEntries(
  part: 3 | 4, questions: readonly ListenQuestion[], picks: Picks, ms: number, run: Run, now: number, id: () => string,
): LogEntry[] {
  return questions.map(({ line_id, answer }, index) => {
    const picked = picks[index] ?? null;
    return toHeardEntry({
      part, line_id, right: LETTERS[answer], picked: picked === null ? "" : LETTERS[picked],
      correct: picked === answer, attempt: 1, ms: ms / questions.length,
    }, run, now, id());
  });
}

/** 토익 듣기의 파트마다 푼 문제 수와 처음에 틀린 수 */
export interface PartStat {
  part: ToeicPart;
  solved: number;
  wrongs: number;
}
export const partStats = (entries: readonly LogEntry[]): PartStat[] =>
  ([1, 2, 3, 4] as const).flatMap((part) => {
    const tried = [...practiceHistoryOf(entries, ({ q_type }) => q_type === `part${part}`).values()];
    return tried.length > 0
      ? [{ part, solved: tried.length, wrongs: tried.filter(({ tries }) => !tries[0].correct).length }]
      : [];
  });
