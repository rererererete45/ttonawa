// 여러 교재의 듣기 문제를 파트마다 한데 모은다 (명세서 6.6). 모두 순수 함수다.
import type { PracticeHistory } from "@/lib/practice/history";
import { weaknessOf, type Weakness } from "@/lib/practice/kinds";
import { createRandom } from "@/lib/quiz/random";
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

export const idsOf = (tasks: readonly Task[]): string[] => tasks.flatMap(({ questions }) => questions.map(({ id }) => id));
export const countOf = (tasks: readonly Task[]): number => tasks.reduce((sum, { questions }) => sum + questions.length, 0);

export interface PartStudy {
  total: number;
  solved: number;
  wrongs: number;
  kinds: readonly (Weakness<HeardKind> & { total: number })[];
  /** 약한 순 */
  weakKinds: readonly HeardKind[];
  /** 지금 풀 만한 단계 */
  level: Level;
}

/** 이만큼은 풀어야 다음 단계로 올린다. */
const LEVEL_LEAST = 10;
const LEVEL_WINDOW = 20;
/** 최근에 이만큼 맞혔으면 다음 단계로 올린다. */
const LEVEL_PASS = 0.8;

/**
 * 너무 쉬우면 늘지 않고 너무 어려우면 소리가 뭉개져 배울 것이 없다. 기초에서 시작해, 그 단계나 더 어려운 단계의
 * 최근 문제를 열에 여덟 맞히면 다음 단계로 올린다.
 */
function levelFor(firsts: readonly { level: Level; time: number; correct: boolean }[]): Level {
  const passed = (level: Level) => {
    const recent = firsts.filter((each) => each.level === level).sort((a, b) => b.time - a.time).slice(0, LEVEL_WINDOW);
    return recent.length >= LEVEL_LEAST && recent.filter(({ correct }) => correct).length >= recent.length * LEVEL_PASS;
  };
  return passed(3) || passed(2) ? 3 : passed(1) ? 2 : 1;
}

/** 한 파트의 지금 실력. 다시 푼 답은 소리를 기억해서 맞힐 수 있어, 처음 푼 답만 센다. */
export function studyOf(part: ToeicPart, tasks: readonly Task[], heard: PracticeHistory): PartStudy {
  const all = tasks.flatMap(({ questions, level }) => questions.map((question) => ({ ...question, level })));
  const firsts = all.flatMap(({ id, kind, level }) => {
    const first = heard.get(id)?.tries[0];
    return first ? [{ id, kind, level, time: first.time, miss: first.correct ? 0 : 1, correct: first.correct }] : [];
  });
  const { list } = weaknessOf<HeardKind>(HEARD_KINDS[part], firsts);
  return {
    total: all.length,
    solved: firsts.length,
    wrongs: firsts.filter(({ correct }) => !correct).length,
    kinds: list.map((each) => ({ ...each, total: all.filter(({ kind }) => kind === each.kind).length })),
    weakKinds: list.filter(({ isWeak }) => isWeak).sort((a, b) => b.weakness - a.weakness).map(({ kind }) => kind),
    level: levelFor(firsts),
  };
}
