// 파트별 연습에 낼 문제를 고른다 (명세서 6.7). 기록과 날짜, 씨앗이 같으면 같은 문제가 나온다.
import type { PracticeHistory, Retry } from "@/lib/practice/history";
import { shuffle, type Random } from "@/lib/quiz/random";
import { kstDay } from "@/lib/time";
import { isDue } from "./heard";
import type { HeardKind } from "./kinds";
import { countOf, isForExam, studyOf, type Level, type PartStudy, type Task } from "./tasks";

/** 전에 틀린 문제는 이 비율(%)까지 낸다. 그 두 배를 넘게 밀리면 busy까지 늘린다. */
const AGAIN_PERCENT = { usual: 40, busy: 60 };
/** 다시 풀 문제를 빼고 남은 자리의 이만큼(%)을 약한 유형으로 채운다. 새 문제가 넉넉해 실전 문제보다 많이 낸다. */
const WEAK_PERCENT = 40;
/** 문장 하나나 문제 하나짜리 연습보다 실제 시험과 같은 모양의 문제를 먼저 낸다. 난이도 한 단계 차이보다 무겁다. */
const NOT_REAL = 12;
/** 새 문제 넷 가운데 하나는 지금보다 한 단계 어려운 것을 낸다. */
const HARDER_EVERY = 4;

/**
 * 시험에 나오는 유형의 비율. ETS가 밝힌 숫자가 아니라 시중 교재가 분석한 것을 어림한 것이다. Part 3과 4는 한 대화에
 * 여러 유형이 섞여 있어 따로 맞추지 않는다.
 */
export const MIX: { 1: Partial<Record<HeardKind, number>>; 2: Partial<Record<HeardKind, number>> } = {
  1: { person: 3, thing: 1, done: 1, being: 1 },
  2: { who: 2, when: 2, where: 2, what: 2, why: 2, how: 2, yes: 3, neg: 3, or: 2, offer: 2, state: 3 },
};

/** 비율대로 count개를 나눈다. 나머지는 모자란 정도가 큰 유형부터 하나씩 준다. */
export function shareOut<Name extends string>(mix: Partial<Record<Name, number>>, count: number): Name[] {
  const entries = Object.entries(mix) as [Name, number][];
  const whole = entries.reduce((sum, [, weight]) => sum + weight, 0);
  const exact = entries.map(([name, weight]) => ({ name, want: (weight * count) / whole }));
  const given = new Map(exact.map(({ name, want }) => [name, Math.floor(want)]));
  const left = count - [...given.values()].reduce((sum, each) => sum + each, 0);
  [...exact].sort((a, b) => (b.want % 1) - (a.want % 1)).slice(0, left)
    .forEach(({ name }) => given.set(name, given.get(name)! + 1));
  return [...given].flatMap(([name, times]) => Array<Name>(times).fill(name));
}

/** 같은 유형이나 같은 편이 이어지지 않게 늘어놓는다. 앞에서부터 되도록 차례를 지킨다. */
export function spread(tasks: readonly Task[]): Task[] {
  const left = [...tasks];
  const placed: Task[] = [];
  while (left.length > 0) {
    const last = placed.at(-1);
    const kind = last?.questions[0].kind;
    const cost = (task: Task) =>
      (last && task.questions[0].kind === kind ? 2 : 0) + (last && task.article.id === last.article.id ? 1 : 0);
    const best = Math.min(...left.map(cost));
    placed.push(...left.splice(left.findIndex((task) => cost(task) === best), 1));
  }
  return placed;
}

/** 점수가 가장 낮은 것. 같으면 앞의 것 */
export function least<T>(items: readonly T[], score: (item: T) => number): T | undefined {
  let [found, best]: [T | undefined, number] = [undefined, Infinity];
  for (const item of items) {
    const each = score(item);
    if (each < best) [found, best] = [item, each];
  }
  return found;
}

export interface DrillPlan {
  tasks: readonly Task[];
  /** 까닭마다의 문제 수 */
  again: number;
  weak: number;
  fresh: number;
  /** 다 풀어서 오래전에 푼 것을 다시 낸 수 */
  old: number;
  /** 다시 풀 날이 됐는데 아직 안 푼 문제 수 */
  waiting: number;
  level: Level;
}

/** 다시 풀 날이 된 것. 한 번도 다시 맞히지 못한 것, 오래 밀린 것부터 */
export function dueTasks(tasks: readonly Task[], heard: PracticeHistory, today: string): Task[] {
  const retryOf = ({ questions }: Task): Retry | undefined =>
    questions.map(({ id }) => heard.get(id)?.retry).filter((retry) => retry && retry.due <= today)
      .sort((a, b) => a!.rights - b!.rights || (a!.due < b!.due ? -1 : 1))[0] ?? undefined;
  return tasks
    .flatMap((task) => {
      const retry = retryOf(task);
      return retry ? [{ task, retry }] : [];
    })
    .sort((a, b) => a.retry.rights - b.retry.rights || (a.retry.due < b.retry.due ? -1 : a.retry.due > b.retry.due ? 1 : 0))
    .map(({ task }) => task);
}

/** 파트마다 하나씩 돌아가며 놓는다. 한 파트가 많이 밀려도 앞의 몇 개만 풀 때 다른 파트가 빠지지 않는다. */
export function takeTurns(parts: readonly (readonly Task[])[]): Task[] {
  const longest = Math.max(0, ...parts.map(({ length }) => length));
  return Array.from({ length: longest }, (_, at) => parts.flatMap((tasks) => tasks[at] ?? [])).flat();
}

export function planDrill({
  tasks, study, heard, today, count, kinds = [], random,
}: {
  /** 한 파트의 것 */
  tasks: readonly Task[];
  study: PartStudy;
  heard: PracticeHistory;
  today: string;
  count: number;
  /** 고른 유형. 비어 있으면 추천대로 낸다. */
  kinds?: readonly HeardKind[];
  random: Random;
}): DrillPlan {
  const pool = kinds.length > 0
    ? tasks.filter(({ questions }) => questions.some(({ kind }) => kinds.includes(kind))) : tasks;
  const usedGroups = new Set<string>();
  const usedArticles = new Map<string, number>();
  const take = (task: Task): Task => {
    usedGroups.add(task.group);
    usedArticles.set(task.article.id, (usedArticles.get(task.article.id) ?? 0) + 1);
    return task;
  };
  const isFree = ({ group }: Task) => !usedGroups.has(group);
  const fill = (candidates: Iterable<Task>, size: number): Task[] => {
    const taken: Task[] = [];
    for (const task of candidates) {
      if (countOf(taken) >= size) break;
      if (isFree(task)) taken.push(take(task));
    }
    return taken;
  };

  // 1. 전에 틀려서 다시 풀 날이 된 문제. 많이 밀렸으면 더 낸다.
  const due = dueTasks(pool, heard, today);
  const usual = Math.max(1, Math.floor((count * AGAIN_PERCENT.usual) / 100));
  const most = countOf(due) > usual * 2 ? Math.floor((count * AGAIN_PERCENT.busy) / 100) : usual;
  const again = fill(due, most);

  // 2. 새 문제. 같은 소리를 들은 적이 없고 지금 단계에 맞는 것부터 고른다.
  const isNew = ({ questions }: Task) => questions.every(({ id }) => !heard.has(id));
  const unheard = shuffle(pool.filter(isNew), random);
  const fresh = unheard.filter((task) => !isForExam(task));
  const heardGroups = new Set(pool.filter((task) => !isNew(task)).map(({ group }) => group));
  let turn = 0;
  const pickFresh = (kind: HeardKind | null): Task[] => {
    turn += 1;
    const wanted = Math.min(3, study.level + (turn % HARDER_EVERY === 0 ? 1 : 0));
    const found = least(
      fresh.filter((task) => isFree(task) && (kind === null || task.questions.some((each) => each.kind === kind))),
      ({ level, group, article, isReal }) =>
        Math.abs(level - wanted) * 10 + (isReal ? 0 : NOT_REAL) + (heardGroups.has(group) ? 5 : 0) + (usedArticles.get(article.id) ?? 0),
    );
    return found ? [take(found)] : [];
  };
  // 다 푼 유형은 가장 오래전에 푼 것부터 다시 낸다. 오늘 푼 것은 내지 않는다.
  const lastTime = ({ questions }: Task) => Math.max(...questions.map(({ id }) => heard.get(id)?.tries.at(-1)?.time ?? 0));
  const olds = pool.filter((task) => !isNew(task) && kstDay(lastTime(task)) !== today).sort((a, b) => lastTime(a) - lastTime(b));
  const pickOld = (kind: HeardKind): Task[] => {
    const found = olds.find((task) => isFree(task) && task.questions.some((each) => each.kind === kind));
    return found ? [take(found)] : [];
  };
  const part = tasks[0]?.part ?? 2;
  const room = Math.max(0, count - countOf(again));
  const weakKinds = kinds.length > 0 ? [] : study.weakKinds;
  const weak: Task[] = [];
  const weakRoom = weakKinds.length > 0 ? Math.floor((room * WEAK_PERCENT) / 100) : 0;
  for (let at = 0, misses = 0; countOf(weak) < weakRoom && misses < weakKinds.length; at += 1) {
    const kind = weakKinds[at % weakKinds.length];
    const newOne = pickFresh(kind);
    const found = newOne.length > 0 ? newOne : pickOld(kind);
    misses = found.length > 0 ? 0 : misses + 1;
    weak.push(...found);
  }
  const natural: Task[] = [];
  const left = () => room - countOf(weak) - countOf(natural);
  if (part <= 2) {
    const mix = MIX[part as 1 | 2];
    const chosen = kinds.length > 0 ? Object.fromEntries(kinds.map((kind) => [kind, mix[kind] ?? 1])) : mix;
    for (const kind of shuffle(shareOut(chosen as Partial<Record<HeardKind, number>>, Math.max(0, left())), random)) {
      natural.push(...pickFresh(kind));
    }
  }
  while (left() > 0) {
    const found = pickFresh(null);
    if (found.length === 0) break;
    natural.push(...found);
  }

  // 3. 새 문제가 모자라면 밀린 것을 더 내고, 그다음은 오래전에 푼 것을 낸다.
  const more = fill(due, left());
  const old = fill(olds, left() - countOf(more));
  // 시험에 쓰려고 남겨 둔 것은 더 낼 것이 없을 때만 낸다.
  natural.push(...fill(unheard, left() - countOf(more) - countOf(old)));

  return {
    // 앞의 몇 문제만 풀고 그만둬도 한 가지만 풀지 않게 고루 섞는다.
    tasks: spread(shuffle([...again, ...more, ...weak, ...natural, ...old], random)),
    again: countOf(again) + countOf(more), weak: countOf(weak), fresh: countOf(natural), old: countOf(old),
    waiting: due.flatMap(({ questions }) => questions).filter(({ id }) => isDue(heard, id, today)).length,
    level: study.level,
  };
}

/** 한 파트의 문제 모음과 지금 실력. 화면이 한 번만 계산해 나눠 쓴다. */
export interface PartPool {
  tasks: readonly Task[];
  study: PartStudy;
}
export const poolOf = (tasks: readonly Task[], heard: PracticeHistory): Record<1 | 2 | 3 | 4, PartPool> => {
  const of = (part: 1 | 2 | 3 | 4): PartPool => {
    const mine = tasks.filter((task) => task.part === part);
    return { tasks: mine, study: studyOf(part, mine, heard) };
  };
  return { 1: of(1), 2: of(2), 3: of(3), 4: of(4) };
};
