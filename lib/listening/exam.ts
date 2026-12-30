// 실제 토익처럼 문제 수와 유형을 맞춘 듣기 시험과 예상 점수 (명세서 6.7)
import { isHeard, parseAnsweredAt, type LogEntry } from "@/lib/logs/rules";
import type { PracticeHistory } from "@/lib/practice/history";
import { shuffle, type Random } from "@/lib/quiz/random";
import { addDays, kstDay } from "@/lib/time";
import { least, MIX, shareOut, spread } from "./drill";
import type { HeardKind } from "./kinds";
import type { ToeicPart } from "./rules";
import { FORGET_DAYS, isForExam, type Level, type Task } from "./tasks";

/** 한 파트만 보는 시험이나, LC 전체 */
export type Form = ToeicPart | "lc";
const PARTS = [1, 2, 3, 4] as const;

/** 실제 시험의 파트마다 문제 수. 모두 100문제다. */
export const REAL: Record<ToeicPart, number> = { 1: 6, 2: 25, 3: 39, 4: 30 };
/** LC 전체를 줄여서 볼 때의 문제 수. 실제 시험의 비율에 맞추고, Part 3과 4는 세 문제씩 늘린다. */
const SHORT: Record<number, Record<ToeicPart, number>> = {
  25: { 1: 2, 2: 8, 3: 9, 4: 6 },
  50: { 1: 3, 2: 14, 3: 18, 4: 15 },
  100: REAL,
};
/** 고를 수 있는 문제 수. 실제와 같은 것은 REAL이나 100이다. */
export const SIZES: Record<Form, readonly number[]> = {
  1: [6, 12, 24], 2: [10, 25, 50], 3: [9, 18, 39], 4: [9, 15, 30], lc: [25, 50, 100],
};
export const realSize = (form: Form): number => (form === "lc" ? 100 : REAL[form]);
export const partsOf = (form: Form, size: number): Partial<Record<ToeicPart, number>> =>
  form === "lc" ? SHORT[size] ?? REAL : { [form]: size };

/** 난이도의 비율. 시험마다 어려운 정도가 달라지면 지난 점수와 견줄 수 없으므로 늘 같게 맞춘다. */
const LEVELS: readonly Level[] = [2, 1, 2, 3, 2, 1, 2, 3, 2, 1];
/** Part 3과 4에서 표나 지도를 보고 푸는 세트의 비율. 실제로 13세트 중 3세트, 10세트 중 2세트이고 끝에 나온다. */
const GRAPHICS: Record<3 | 4, number> = { 3: 3 / 13, 4: 2 / 10 };

/**
 * 시험 문제를 고른다. 연습과 달리 약한 유형을 더 내지 않는다. 실제 비율대로, 풀어 본 적 없는 문제로 내야
 * 점수가 지금 실력을 나타낸다.
 */
export function composeExam({
  tasks, heard, today, form, size, random,
}: {
  tasks: readonly Task[];
  heard: PracticeHistory;
  today: string;
  form: Form;
  size: number;
  random: Random;
}): Task[] {
  const forgotten = addDays(today, -FORGET_DAYS);
  const staleness = (task: Task): number => {
    const times = task.questions.flatMap(({ id }) => heard.get(id)?.tries.at(-1)?.time ?? []);
    if (times.length === 0) return 0;
    return kstDay(Math.max(...times)) <= forgotten ? 1 : 2;
  };
  const wanted = partsOf(form, size);
  return PARTS.flatMap((part) => {
    const count = wanted[part] ?? 0;
    const pool = shuffle(tasks.filter((task) => task.part === part && task.isReal), random)
      .map((task) => ({ task, stale: staleness(task) }));
    // 한 사진의 다른 문장을 풀어 봤으면 네 문장을 이미 들은 것이다.
    const groups = new Map<string, number>();
    for (const { task, stale } of pool) groups.set(task.group, Math.max(groups.get(task.group) ?? 0, stale));
    const used = new Set<string>();
    const articles = new Map<string, number>();
    let turn = 0;
    const pick = (fits: (task: Task) => boolean): Task[] => {
      const level = LEVELS[turn % LEVELS.length];
      const found = least(
        pool.filter(({ task }) => !used.has(task.group) && fits(task)),
        ({ task }) =>
          groups.get(task.group)! * 1000 + (isForExam(task) ? 0 : 15) + Math.abs(task.level - level) * 10 +
          (articles.get(task.article.id) ?? 0),
      )?.task;
      if (!found) return [];
      turn += 1;
      used.add(found.group);
      articles.set(found.article.id, (articles.get(found.article.id) ?? 0) + 1);
      return [found];
    };
    const picked: Task[] = [];
    if (part <= 2) {
      for (const kind of shuffle(shareOut<HeardKind>(MIX[part as 1 | 2], count), random)) {
        picked.push(...pick((task) => task.questions[0].kind === kind));
      }
      while (picked.length < count) {
        const more = pick(() => true);
        if (more.length === 0) break;
        picked.push(...more);
      }
      return spread(picked);
    }
    const sets = count / 3;
    const hasGraphic = ({ questions }: Task) => questions.some(({ kind }) => kind === "graphic");
    const graphics = Math.round(sets * GRAPHICS[part as 3 | 4]);
    const last: Task[] = [];
    while (last.length < graphics) {
      const more = pick(hasGraphic);
      if (more.length === 0) break;
      last.push(...more);
    }
    while (picked.length + last.length < sets) {
      const more = pick((task) => !hasGraphic(task));
      const any = more.length > 0 ? more : pick(() => true);
      if (any.length === 0) break;
      picked.push(...any);
    }
    return [...picked, ...last];
  });
}

/** 교재에 실린 모의고사 한 회. 단원 이름에 `모의고사`가 있고 네 파트가 모두 있으면 통째로 풀 수 있다. */
export interface MockTest {
  /** 시트에 적힌 단원 */
  unit: string;
  /** 예: `시원스쿨 550+ 1회` */
  name: string;
  tasks: readonly Task[];
  /** 한 문제라도 풀어 봤는가 */
  isOpened: boolean;
}
export function mockTestsOf(tasks: readonly Task[], heard: PracticeHistory): MockTest[] {
  return [...Map.groupBy(tasks.filter(({ article: { unit } }) => unit.includes("모의고사")), ({ article: { unit } }) => unit)]
    .filter(([, mine]) => PARTS.every((part) => mine.some((task) => task.part === part)))
    .map(([unit, mine]) => ({
      unit, name: unit.replace(" / ", " ").replace(/(?:실전 )?모의고사\s*/, "").trim(),
      tasks: [...mine].sort((a, b) => a.part - b.part || a.article.no - b.article.no || a.from - b.from),
      isOpened: mine.some(({ questions }) => questions.some(({ id }) => heard.has(id))),
    }));
}
/** 아직 펴지 않은 모의고사의 문제는 연습에 섞지 않는다. 미리 풀어 버리면 시험으로 볼 것이 없다. */
export function withoutSealed(tasks: readonly Task[], tests: readonly MockTest[]): readonly Task[] {
  const sealed = new Set(tests.filter(({ isOpened }) => !isOpened).map(({ unit }) => unit));
  return sealed.size === 0 ? tasks : tasks.filter(({ article: { unit } }) => !sealed.has(unit));
}

/** 답을 고를 시간(초). 실제 시험은 Part 1과 2에서 5초, Part 3과 4에서 세 문제를 읽어 주는 동안까지 36초쯤이다. */
export const ANSWER_SECONDS: Record<ToeicPart, number> = { 1: 5, 2: 5, 3: 36, 4: 36 };
/** Part 3과 4의 첫 세트는 안내가 나오는 동안 문제를 미리 읽는다. */
export const READ_SECONDS = 30;

/** 시험에 걸리는 시간(분) */
export function minutesOf(tasks: readonly Task[]): number {
  const seconds = tasks.reduce((sum, { article: { lines }, part, from, to }) =>
    sum + lines[to].end - lines[from].start + ANSWER_SECONDS[part], 0);
  return Math.max(1, Math.round(seconds / 60));
}

/**
 * 100문제 가운데 맞힌 수를 5~495점으로 바꾼 범위. ETS의 공식 문제집에 참고용으로 실린 표다. 실제 시험은 회차마다
 * 난이도에 맞춰 바꾸고 그 표를 밝히지 않으므로, 한 점수가 아니라 범위로만 보여 준다.
 */
const SCORES: readonly (readonly [from: number, low: number, high: number])[] = [
  [96, 475, 495], [91, 435, 495], [86, 405, 470], [81, 370, 450], [76, 345, 420], [71, 320, 390], [66, 290, 360],
  [61, 265, 335], [56, 235, 310], [51, 210, 280], [46, 180, 255], [41, 160, 230], [36, 130, 205], [31, 105, 175],
  [26, 85, 145], [21, 60, 115], [16, 30, 90], [11, 5, 70], [6, 5, 60], [1, 5, 50], [0, 5, 35],
];

export interface PartScore {
  part: ToeicPart;
  right: number;
  total: number;
}

/** LC 전체의 점수를 어림하려면 이만큼은 풀어야 하고, 푼 파트가 실제 시험의 이만큼은 차지해야 한다. */
const LEAST = { answers: 25, weight: 25 } as const;
const scoresAt = (raw: number) => SCORES.find(([from]) => Math.round(Math.min(Math.max(raw, 0), 1) * 100) >= from)!;

/**
 * 푼 파트의 정답률이 LC 전체에서도 같다고 보고 낸 점수의 범위. 실제보다 적게 풀었으면 운이 섞인 만큼 범위를 넓힌다.
 * Part 1만 몇 개 푼 것처럼 LC 전체를 말할 수 없으면 null이다.
 */
export function scoreOf(parts: readonly PartScore[]): readonly [low: number, high: number] | null {
  const taken = parts.filter(({ total }) => total > 0);
  const weight = taken.reduce((sum, { part }) => sum + REAL[part], 0);
  const answers = taken.reduce((sum, { total }) => sum + total, 0);
  if (weight < LEAST.weight || answers < LEAST.answers) return null;
  const raw = taken.reduce((sum, { part, right, total }) => sum + (REAL[part] * right) / total, 0) / weight;
  // 다 맞혔어도 다음에 하나쯤은 틀릴 수 있다.
  const rate = (raw * answers + 0.5) / (answers + 1);
  const luck = Math.sqrt(Math.max(0, rate * (1 - rate) * (1 / answers - 1 / 100)));
  return [scoresAt(raw - luck)[1], scoresAt(raw + luck)[2]];
}

/**
 * 시험의 묶음 번호(session_id)에 무슨 시험인지 적어 둔다. 앞의 네 글자는 시험이라는 표시, 다음은 파트(0은 LC 전체),
 * 다음 세 글자는 문제 수다. 기록에 새 열을 만들지 않아도 어느 기기에서나 지난 점수를 다시 낼 수 있다.
 */
const MARK = "7e57";
export const examSession = (form: Form, count: number, uuid: string): string =>
  `${MARK}${form === "lc" ? 0 : form}${count.toString(16).padStart(3, "0")}${uuid.slice(8)}`;

export interface Exam {
  id: string;
  form: Form;
  time: number;
  parts: readonly PartScore[];
  right: number;
  total: number;
}

/** 끝까지 푼 시험들. 최근 것부터. 도중에 그만둔 시험은 점수가 없다. */
export function examsOf(entries: readonly LogEntry[]): Exam[] {
  const bySession = new Map<string, Map<string, LogEntry>>();
  for (const entry of entries) {
    if (!isHeard(entry) || entry.attempt !== 1 || !entry.session_id.startsWith(MARK)) continue;
    const known = bySession.get(entry.session_id) ?? new Map<string, LogEntry>();
    bySession.set(entry.session_id, known.set(entry.word_id, entry));
  }
  return [...bySession].flatMap(([id, answers]) => {
    const [code, count] = [Number(id[4]), Number.parseInt(id.slice(5, 8), 16)];
    const parts = PARTS.flatMap((part) => {
      const mine = [...answers.values()].filter(({ q_type }) => q_type === `part${part}`);
      return mine.length > 0 ? [{ part, total: mine.length, right: mine.filter(({ correct }) => correct).length }] : [];
    });
    // 우연히 같은 글자로 시작하는 연습의 번호를 시험으로 잘못 보지 않게, 문제 수와 파트까지 맞는지 본다.
    if (answers.size !== count || !(code === 0 || (parts.length === 1 && parts[0].part === code))) return [];
    return [{
      id, form: code === 0 ? "lc" as const : (code as ToeicPart), parts, total: count,
      time: Math.max(...[...answers.values()].map(({ answered_at }) => parseAnsweredAt(answered_at) ?? 0)),
      right: parts.reduce((sum, { right }) => sum + right, 0),
    }];
  }).sort((a, b) => b.time - a.time);
}
