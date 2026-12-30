// 여러 교재의 듣기 문제를 파트마다 한데 모은다 (명세서 6.7). 모두 순수 함수다.
import type { PracticeHistory } from "@/lib/practice/history";
import { weaknessOf, type Weakness } from "@/lib/practice/kinds";
import { createRandom } from "@/lib/quiz/random";
import { addDays } from "@/lib/time";
import { itemsOf, scenesOf } from "./heard";
import { HEARD_KINDS, heardKindOf, type HeardKind } from "./kinds";
import { lastToHear, plainOf, toeicPartOf, type Article, type ToeicPart } from "./rules";

/** 1 기초, 2 중급, 3 고급 */
export type Level = 1 | 2 | 3;

/** 한 번 듣고 푸는 것. Part 1과 2는 문제 하나, Part 3과 4는 대화나 담화 하나에 딸린 문제들이다. */
export interface Task {
  article: Article;
  part: ToeicPart;
  level: Level;
  /** 듣는 줄들. 자리로 적는다. */
  from: number;
  to: number;
  questions: readonly { id: string; kind: HeardKind }[];
  /** 같은 소리를 듣는 것끼리 같다. 한 번 풀 때 하나만 낸다. */
  group: string;
  /** 실제 시험과 같은 모양인가. 사진 하나에 문장 넷, 대화 하나에 문제 셋 */
  isReal: boolean;
}

/** 교재의 이름에 적힌 목표 점수로 정한다. */
export const levelOf = ({ unit }: Pick<Article, "unit">): Level =>
  /START|[45]\d0\+/.test(unit) ? 1 : /[89]\d0\+/.test(unit) ? 3 : 2;

export function tasksOf(articles: readonly Article[]): Task[] {
  // 보기를 섞는 순서는 문제를 낼 때 다시 정한다. 여기서는 낼 수 있는지만 본다.
  const random = createRandom(1);
  return articles.flatMap((article): Task[] => {
    const part = toeicPartOf(article);
    if (part === null) return [];
    const base = { article, part, level: levelOf(article) };
    const textOf = (id: string) => plainOf(article.lines.find(({ line_id }) => line_id === id)?.en ?? "");
    if (part >= 3) {
      const questions = article.questions.map(({ line_id, graphic }) =>
        ({ id: line_id, kind: heardKindOf(part, textOf(line_id), graphic !== "") }));
      return questions.length > 0
        ? [{ ...base, from: 0, to: lastToHear(article), questions, group: article.id, isReal: questions.length === 3 }] : [];
    }
    const scenes = part === 1 ? scenesOf(article) : [];
    return (scenes.length > 0 ? scenes : itemsOf(article, random)).map(({ line_id: id, from, to }) => ({
      ...base, from, to, questions: [{ id, kind: heardKindOf(part, textOf(id)) }],
      group: article.lines[from].line_id, isReal: part === 2 || to - from === 3,
    }));
  });
}

/** 이만큼 지나면 들은 소리를 잊었다고 본다. 그 뒤에 푼 답은 처음 푼 것처럼 실력을 보여 준다. */
export const FORGET_DAYS = 14;

/**
 * 셋 가운데 하나쯤은 시험에 쓰려고 남겨 둔다. 연습에서 이미 푼 문제가 시험에 나오면 점수가 실력보다 높게 나온다.
 * 기기마다 다르지 않게 번호로 정한다. 연습에서는 더 낼 것이 없을 때만 낸다.
 */
export function isForExam({ group, isReal }: Pick<Task, "group" | "isReal">): boolean {
  let mixed = 7;
  for (const letter of group) mixed = (Math.imul(mixed, 31) + letter.charCodeAt(0)) >>> 0;
  return isReal && mixed % 3 === 0;
}

export const idsOf = (tasks: readonly Task[]): string[] => tasks.flatMap(({ questions }) => questions.map(({ id }) => id));
export const countOf = (tasks: readonly Task[]): number => tasks.reduce((sum, { questions }) => sum + questions.length, 0);

export interface PartStudy {
  total: number;
  /** 한 번이라도 푼 문제 수 */
  solved: number;
  /** 실력을 재는 데 쓴 답의 수와 그중 틀린 수 */
  answers: number;
  wrongs: number;
  kinds: readonly (Weakness<HeardKind> & { total: number })[];
  /** 약한 순 */
  weakKinds: readonly HeardKind[];
  /** 지금 풀 만한 단계 */
  level: Level;
}

/** 단계를 옮기려면 그 단계의 문제를 이만큼은 풀어야 한다. */
const LEVEL_LEAST = 10;
const LEVEL_WINDOW = 20;
/** 최근에 이만큼 맞혔으면 올리고, 이만큼도 못 맞혔으면 내린다. 사이를 넓게 두어 오르락내리락하지 않게 한다. */
const LEVEL_UP = 0.8;
const LEVEL_DOWN = 0.5;

/**
 * 너무 쉬우면 늘지 않고 너무 어려우면 소리가 뭉개져 배울 것이 없다. 기초에서 시작해 푼 차례대로 따라가며 옮긴다.
 * 교재에서 더 어려운 단계를 잘 풀었으면 그 위로 바로 올린다.
 */
function levelFor(answers: readonly { level: Level; time: number; correct: boolean }[]): Level {
  let now: Level = 1;
  const recent: Record<Level, boolean[]> = { 1: [], 2: [], 3: [] };
  const rate = (level: Level): number | null =>
    recent[level].length < LEVEL_LEAST ? null : recent[level].filter(Boolean).length / recent[level].length;
  for (const { level, correct } of [...answers].sort((a, b) => a.time - b.time)) {
    recent[level] = [...recent[level], correct].slice(-LEVEL_WINDOW);
    if (level >= now && level < 3 && (rate(level) ?? 0) >= LEVEL_UP) now = (level + 1) as Level;
    else if (level === now && now > 1 && (rate(now) ?? 1) < LEVEL_DOWN) {
      now = (now - 1) as Level;
      // 전에 잘 풀었던 것으로 곧바로 다시 올라가지 않게 새로 센다.
      recent[now] = [];
    }
  }
  return now;
}

/** 한 파트의 지금 실력. 며칠 만에 다시 푼 답은 소리를 기억해서 맞힐 수 있어, 처음 푼 답과 잊을 만큼 지나서 푼 답만 센다. */
export function studyOf(part: ToeicPart, tasks: readonly Task[], heard: PracticeHistory): PartStudy {
  const all = tasks.flatMap(({ questions, level }) => questions.map((question) => ({ ...question, level })));
  const answers = all.flatMap(({ id, kind, level }) =>
    (heard.get(id)?.tries ?? [])
      .filter(({ day }, at, tries) => at === 0 || addDays(tries[at - 1].day, FORGET_DAYS) <= day)
      .map(({ time, correct }) => ({ id, kind, level, time, miss: correct ? 0 : 1, correct })));
  const { list } = weaknessOf<HeardKind>(HEARD_KINDS[part], answers);
  return {
    total: all.length,
    solved: all.filter(({ id }) => heard.has(id)).length,
    answers: answers.length,
    wrongs: answers.filter(({ correct }) => !correct).length,
    kinds: list.map((each) => ({ ...each, total: all.filter(({ kind }) => kind === each.kind).length })),
    weakKinds: list.filter(({ isWeak }) => isWeak).sort((a, b) => b.weakness - a.weakness).map(({ kind }) => kind),
    level: levelFor(answers),
  };
}
