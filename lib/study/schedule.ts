// 언제 다시 볼지 정한다 (명세서 6.1). ts-fsrs를 부르는 곳은 여기뿐이다.
import {
  checkFSRS7Parameters, clipFSRS7Parameters, FSRS7_DEFAULT_WEIGHTS, FSRS7_MODEL_BOUNDS, FSRS7Algorithm,
} from "ts-fsrs/models/fsrs-7";
import { languageOfId } from "@/lib/languages";
import { addDays, daysBetween, kstDay } from "@/lib/time";
import { KNOWN_LONGEST, LONGEST, SPREAD, TARGET_RETENTION } from "./config";

/** 기억의 모양을 정하는 34개의 수. 많은 사람의 기록으로 낸 기본값이거나, 내 기록에 맞춘 값이다 (lib/study/tune.ts). */
export type Weights = readonly number[];
export const DEFAULT_WEIGHTS: Weights = FSRS7_DEFAULT_WEIGHTS;

/** 시트에서 읽은 값이 쓸 수 있는 34개의 수인가 */
export function isWeights(value: unknown): value is Weights {
  if (!Array.isArray(value) || value.length !== DEFAULT_WEIGHTS.length || !value.every((each) => Number.isFinite(each))) return false;
  try {
    checkFSRS7Parameters(value);
    return true;
  } catch {
    return false;
  }
}

/** 맞춰서 나온 값을 시트에 적기 좋게 자르고, 자르다 한계를 벗어난 것은 한계로 맞춘다. 수가 아닌 것이 있으면 null */
export function toWeights(values: readonly number[]): Weights | null {
  if (values.length !== DEFAULT_WEIGHTS.length || !values.every(Number.isFinite)) return null;
  const rounded = clipFSRS7Parameters(values.map((each) => Math.round(each * 1e6) / 1e6));
  return isWeights(rounded) ? rounded : null;
}

/** 답 한 번. 시각은 밀리초, 등급은 1~4 */
export interface Review {
  time: number;
  grade: number;
}

/**
 * FSRS-7은 하루를 넘겨 떠올린 기억(stability)과 방금 본 기억(stabilityFast)을 따로 센다. 그래서 같은 날 여러 번
 * 맞힌 것을 오래 기억하는 것으로 착각하지 않는다.
 */
export interface Schedule {
  /** 다음 복습일. 한국 시간의 날짜 */
  due: string;
  /** 마지막으로 답한 날 */
  day: string;
  /** 다음 복습까지 두어도 되는 날 수. 기억할 확률이 목표(TARGET_RETENTION)로 떨어질 때까지이고, 확인한 날이 적으면 더 짧다. */
  wait: number;
  stability: number;
  stabilityFast: number;
  difficulty: number;
  reps: number;
  lapses: number;
  /** states 탭에 적는 상태 번호. 학습 단계를 따로 두지 않아 한 번 풀면 늘 2(복습)다. */
  state: number;
  weights: Weights;
}

const DAY_MS = 24 * 60 * 60 * 1000;

const models = new WeakMap<Weights, FSRS7Algorithm>();
function modelOf(weights: Weights): FSRS7Algorithm {
  let model = models.get(weights);
  if (!model) models.set(weights, (model = new FSRS7Algorithm([...weights], FSRS7_MODEL_BOUNDS)));
  return model;
}

/** 글자를 고르게 흩어진 수로 바꾼다 (FNV-1a). */
function hashOf(text: string): number {
  let hash = 0x811c9dc5;
  for (let at = 0; at < text.length; at += 1) hash = Math.imul(hash ^ text.charCodeAt(at), 0x01000193) >>> 0;
  return hash;
}

/** 간격을 단어마다 조금씩 다르게 잡는다. 같은 단어의 같은 차례면 언제나 같다. */
export function spread(days: number, key: string): number {
  if (days < SPREAD.least) return days;
  const [from, to] = [Math.round(days * SPREAD.from), Math.round(days * SPREAD.to)];
  return from + (hashOf(key) % (to - from + 1));
}

/** 푼 순서대로 넘긴 답을 처음부터 다시 계산한다. 한 번은 있어야 한다. key는 복습일을 흩는 데 쓰는 단어 번호다. */
export function scheduleOf(reviews: readonly Review[], key = "", weights: Weights = DEFAULT_WEIGHTS): Schedule {
  const model = modelOf(weights);
  let memory: ReturnType<FSRS7Algorithm["next_state"]> | null = null;
  let [last, lapses] = [reviews[0].time, 0];
  /** 마지막으로 틀린 뒤에 맞힌 날들 */
  let rights = new Set<string>();
  for (const { time, grade } of reviews) {
    if (memory && grade === 1) lapses += 1;
    if (grade === 1) rights = new Set();
    else rights.add(kstDay(time));
    memory = model.next_state(memory, Math.max(0, time - last) / DAY_MS, grade);
    last = time;
  }
  const day = kstDay(last);
  const steps = reviews[0].grade === 4 && lapses === 0 ? KNOWN_LONGEST : LONGEST;
  const longest = steps[Math.min(Math.max(rights.size, 1), steps.length) - 1];
  // 복습일은 날짜로 센다. 하루가 지나기 전에 잊을 단어도 오늘은 확인을 마쳤으므로 내일 본다.
  const wait = Math.min(longest, Math.max(1, Math.round(model.next_interval(memory!, TARGET_RETENTION[languageOfId(key)]))));
  return {
    due: addDays(day, key === "" ? wait : spread(wait, `${key} ${reviews.length}`)),
    day, wait, ...memory!, reps: reviews.length, lapses, state: 2, weights,
  };
}

/** 이날 기억하고 있을 확률. 기기의 시계가 틀려 마지막 복습이 더 뒤면 막 본 것으로 친다. */
export const recallOn = (day: string, schedule: Schedule): number =>
  recallAfter(Math.max(0, daysBetween(schedule.day, day)), schedule);

/** 마지막으로 푼 뒤 이만큼 지났을 때 기억하고 있을 확률. 날의 중간도 된다. */
export const recallAfter = (away: number, schedule: Schedule): number =>
  modelOf(schedule.weights).curve(away, schedule).retrievability;
