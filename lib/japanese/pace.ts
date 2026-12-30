import { DECKS, type Deck } from "./rules";

/** 바로 고를 수 있는 날수. 끝나는 날을 직접 정하면 그 사이의 어느 날수도 된다. */
export const PACES = [30, 60, 90] as const;
export const MIN_PACE = 7;
export const MAX_PACE = 365;
export const isPace = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= MIN_PACE && (value as number) <= MAX_PACE;
export const toPace = (days: number): number => Math.min(MAX_PACE, Math.max(MIN_PACE, Math.round(days)));

/** 단계마다 며칠에 끝낼지. 0이면 하지 않는다. */
export type CoursePlan = Readonly<Record<Deck, number>>;

/** 추천하는 날수. 어느 급수에서도 새 단어가 하루 20개 안팎이라 10~20분이면 된다 (명세서 6.6). */
export const DEFAULT_PLAN: CoursePlan = { N5: 30, N4: 30, N3: 90, N2: 90, N1: 150, kanji: 0 };

/** jlpt 탭을 넣기 전에 한자만 할 때의 날수. 한 달에 하면 하루 1시간이 넘는다. */
export const LONE_PACE = 90;

export interface Stage {
  deck: Deck;
  pace: number;
}

/** 시트에 있는 단어장으로 순서대로 하는 단계들. 고른 것이 시트에 하나도 없으면 있는 것의 첫째를 한다. */
export function stagesIn(plan: CoursePlan, available: readonly Deck[]): readonly Stage[] {
  const stages = available.flatMap((deck): Stage[] => (plan[deck] === 0 ? [] : [{ deck, pace: plan[deck] }]))
    .sort((a, b) => DECKS.indexOf(a.deck) - DECKS.indexOf(b.deck));
  return stages.length > 0 ? stages : available.slice(0, 1).map((deck) => ({ deck, pace: LONE_PACE }));
}

/** 이보다 많으면 하루에 다 보기 어렵다고 알린다. */
export const TOO_MANY = 200;

/**
 * 새 단어 하나에 드는 시간(분). 복습까지 넣은 것이다. 커리큘럼을 처음부터 끝까지 흉내 낸 하루 평균을 새 단어 수로
 * 나눴다 (명세서 6.6). 쉬운 급수에는 아는 단어가 많고, 뒤로 갈수록 앞에서 배운 단어의 복습이 쌓인다.
 */
const MINUTES: Record<Deck, number> = { N5: 0.45, N4: 0.7, N3: 0.93, N2: 1, N1: 1.1, kanji: 0.6 };
export const minutesFor = (deck: Deck, daily: number): number => Math.max(5, Math.round((MINUTES[deck] * daily) / 5) * 5);
