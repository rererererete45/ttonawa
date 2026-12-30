// 언제 다시 볼지 정한다 (명세서 6.1). ts-fsrs를 부르는 곳은 여기뿐이다.
import { dateChrono, defineScheduler, type Grade } from "ts-fsrs";
import {
  schedulerDesiredRetentionMiddleware, schedulerMaximumIntervalMiddleware,
  schedulerMonotonicIntervalMiddleware, schedulerScheduledDaysMiddleware, schedulerStatsMiddleware,
} from "ts-fsrs/middlewares";
import { FSRS6_DEFAULT_WEIGHTS, FSRS6Model } from "ts-fsrs/models/fsrs-6";
import { addDays, daysBetween } from "@/lib/time";
import { MAX_INTERVAL_DAYS, SPREAD, TARGET_RETENTION } from "./config";

/**
 * 하루 단위로 세는 FSRS-6이다. 안정도가 하나라서 states 탭의 열과 맞는다.
 * 분 단위 학습 단계와 무작위 간격은 넣지 않는다. 그래서 같은 기록이면 언제나 같은 값이 나온다.
 * 복습일이 한날에 몰리는 것은 아래의 spread로 푼다.
 */
const scheduler = defineScheduler({ model: FSRS6Model, chrono: dateChrono })
  .use(
    schedulerDesiredRetentionMiddleware,
    schedulerStatsMiddleware,
    schedulerScheduledDaysMiddleware,
    schedulerMaximumIntervalMiddleware,
    schedulerMonotonicIntervalMiddleware,
  )
  .create({
    config: {
      weights: [...FSRS6_DEFAULT_WEIGHTS],
      enableShortTerm: false,
      numRelearningSteps: 0,
      fractionalDays: false,
      desiredRetention: TARGET_RETENTION,
      maximumInterval: MAX_INTERVAL_DAYS,
    },
  });

/** 복습 한 번. day는 한국 시간의 날짜다. */
export interface Review {
  day: string;
  grade: number;
}

export interface Schedule {
  /** 다음 복습일. 한국 시간의 날짜 */
  due: string;
  /** 마지막으로 복습한 날 */
  day: string;
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  /** ts-fsrs의 상태 번호. 학습 단계를 쓰지 않아 한 번 풀면 늘 2(복습)다. */
  state: number;
}

/**
 * ts-fsrs는 날짜를 UTC로 센다. 그대로 넘기면 한국 시간 0시~9시에 푼 답이 전날 것이 된다.
 * 한국 날짜의 UTC 0시를 넘겨서, 기기의 시간대와 관계없이 한국의 하루로 세게 한다.
 */
const asUtc = (day: string) => new Date(`${day}T00:00:00Z`);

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

/** 푼 순서대로 넘긴 복습을 처음부터 다시 계산한다. 한 번은 있어야 한다. key는 복습일을 흩는 데 쓰는 단어 번호다. */
export function scheduleOf(reviews: readonly Review[], key = ""): Schedule {
  const history = reviews.map(({ day, grade }) => ({ reviewTime: asUtc(day), rating: grade as Grade }));
  const { stability, difficulty, reps, lapses, state, scheduledDays } = scheduler.forward({ history }).at(-1)!.card;
  const { day } = reviews.at(-1)!;
  const due = addDays(day, key === "" ? scheduledDays : spread(scheduledDays, `${key} ${reps}`));
  return { due, day, stability, difficulty, reps, lapses, state };
}

/** 이날 기억하고 있을 확률. 기기의 시계가 틀려 마지막 복습이 더 뒤면 막 본 것으로 친다. */
export const recallOn = (day: string, schedule: Schedule): number =>
  recallAfter(Math.max(0, daysBetween(schedule.day, day)), schedule);

/** 마지막으로 푼 뒤 이만큼 지났을 때 기억하고 있을 확률. 날의 중간도 된다. */
export const recallAfter = (away: number, { stability, difficulty }: Schedule): number =>
  scheduler.model.forgettingCurve({ stability, difficulty }, away);
