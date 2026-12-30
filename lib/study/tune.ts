// 기억의 모양을 내 기록에 맞춘다 (명세서 6.1). 계산은 서버가 하고, 여기에는 언제 하고 무엇을 넘길지만 있다.
import { isAboutWord, parseAnsweredAt, type LogEntry } from "@/lib/logs/rules";
import { daysBetween } from "@/lib/time";
import { reviewsOf, type History } from "./history";
import { isWeights, type Review, type Weights } from "./schedule";

export interface MemoryModel {
  /** 내 기록에 맞춘 값. 맞춰 봤지만 기본값보다 나아지지 않았으면 null */
  weights: Weights | null;
  /** 맞춰 본 날과 그때까지의 복습 수 */
  day: string;
  reviews: number;
  /** 맞추는 데 쓰지 않은 기록으로 잰 예측의 오차(로그 손실). 작을수록 잘 맞는다. */
  before: number;
  after: number;
}

const isPositive = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value > 0;

export function isMemoryModel(value: unknown): value is MemoryModel {
  const { weights, day, reviews, before, after } = (value ?? {}) as Partial<Record<keyof MemoryModel, unknown>>;
  return (weights === null || isWeights(weights)) && typeof day === "string" && /^\d{4}-\d\d-\d\d$/.test(day)
    && Number.isSafeInteger(reviews) && isPositive(reviews) && isPositive(before) && isPositive(after);
}

/** 맞추기 시작하는 복습 수와, 그 가운데 하루를 넘겨 떠올린 복습 수 */
export const ENOUGH = { reviews: 400, days: 100 } as const;
/** 복습이 이만큼 늘면 다시 맞춘다. 많이 안 늘었어도 한 달이 지나면 다시 맞춘다. */
const GROWN = 1.5;
const MONTH = { days: 30, grown: 1.1 } as const;
/** 기본값보다 오차가 이만큼은 줄어야 바꾼다. */
export const LEAST_GAIN = 0.995;

export interface ReviewCount {
  /** 처음 본 것을 뺀 복습 수 */
  reviews: number;
  /** 그 가운데 하루를 넘겨 떠올린 것 */
  days: number;
}

/** 화면이 이미 계산해 둔 것으로 센다. */
export function countReviews(history: History): ReviewCount {
  let [reviews, days] = [0, 0];
  for (const { schedule, tries } of history.values()) {
    reviews += schedule.reps - 1;
    days += new Set(tries.map(({ day }) => day)).size - 1;
  }
  return { reviews, days };
}

export function wantsTuning({ reviews, days }: ReviewCount, model: MemoryModel | null, today: string): boolean {
  if (reviews < ENOUGH.reviews || days < ENOUGH.days) return false;
  if (!model) return true;
  return reviews >= model.reviews * GROWN
    || (daysBetween(model.day, today) >= MONTH.days && reviews >= model.reviews * MONTH.grown);
}

/** 단어마다 푼 순서대로 놓은 답 */
export function sequencesOf(entries: readonly LogEntry[]): Review[][] {
  const byWord = new Map<string, Map<string, LogEntry>>();
  for (const entry of entries) {
    if (!isAboutWord(entry) || parseAnsweredAt(entry.answered_at) === null) continue;
    const logs = byWord.get(entry.word_id) ?? new Map<string, LogEntry>();
    byWord.set(entry.word_id, logs.set(entry.log_id, entry));
  }
  return [...byWord.values()].map((logs) => reviewsOf(logs.values())).filter(({ length }) => length > 1);
}
