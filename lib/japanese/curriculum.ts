// 일본어 커리큘럼 (명세서 6.6). 날짜가 아니라 배운 것을 보고 정하므로, 하루 쉬면 그만큼 뒤로 밀릴 뿐이다.
// 여기 오는 words의 day는 calendar.ts가 정한 날이다. 0은 하지 않는 단계의 단어다.
import { doneToday, answeredOn, arrange, findReturning, paceFor, type Plan } from "@/lib/study/today";
import type { History } from "@/lib/study/history";
import type { Proof } from "@/lib/study/proof";
import { addDays, daysBetween } from "@/lib/time";
import type { Word } from "@/lib/words/rules";
import type { Topics } from "@/lib/words/view";
import type { CourseDay } from "./calendar";
import { toPace } from "./pace";
import { DECKS, type Deck } from "./rules";

/**
 * 하루에 보는 복습은 새 낱말의 열 배까지다. 넘친 것은 다음 날로 미루고, 그만큼 새 낱말을 줄인다. 며칠 쉬고
 * 돌아온 날에 몰아서 하지 않게 한다. 이보다 적게 정하면 날마다 해도 복습이 막혀 커리큘럼이 끝나지 않는다.
 */
export const mostReviews = (daily: number): number => Math.min(400, Math.max(150, daily * 10));

/** 하루에 새로 보는 만큼 */
export interface Unit {
  day: number;
  words: readonly Word[];
}

export const unitsOf = (words: readonly Word[]): Unit[] =>
  [...Map.groupBy(words.filter(({ archived, day }) => !archived && day > 0), ({ day }) => day)]
    .sort(([a], [b]) => a - b)
    .map(([day, list]) => ({ day, words: list }));

/** 오늘이 시작될 때 아직 본 적이 없던 낱말인가. 오늘 처음 본 것은 오늘 몫에 든다. */
const wasUnseen = (word: Word, history: History, today: string): boolean =>
  !history.get(word.word_id)?.tries.some(({ day }) => day < today);

/**
 * 오늘 새로 볼 하루치. 하던 것이 있으면 그것부터 끝낸다. 남은 것이 반도 안 되면 다음 하루치까지 본다.
 * 어제 조금 남겼다고 오늘 하루를 다 쓰면 끝나는 날이 자꾸 밀린다.
 */
export function todaysUnits(units: readonly Unit[], history: History, today: string): Unit[] {
  const at = units.findIndex(({ words }) => words.some((word) => wasUnseen(word, history, today)));
  if (at < 0) return [];
  const left = units[at].words.filter((word) => wasUnseen(word, history, today)).length;
  return left < units[at].words.length / 2 ? units.slice(at, at + 2) : [units[at]];
}

export interface DayState extends CourseDay {
  words: number;
  /** 한 번이라도 푼 낱말 */
  seen: number;
}

export interface StageState {
  deck: Deck;
  days: readonly DayState[];
  /** 모두 본 날의 수 */
  finished: number;
  /** 이대로 하면 새 낱말을 보기 시작하는 날과 다 보는 날. 이미 다 봤으면 null이다. 하고 있으면 from은 오늘이다. */
  from: string | null;
  until: string | null;
}

export interface Curriculum {
  days: readonly DayState[];
  /** 하는 순서대로 */
  stages: readonly StageState[];
  /** 오늘 새로 보는 일차들. 모두 봤으면 비어 있다. */
  now: readonly number[];
  /** 이대로 하면 새 낱말을 모두 보는 날. 이미 다 봤으면 null */
  lastDay: string | null;
}

export function curriculumOf(
  words: readonly Word[], days: readonly CourseDay[], history: History, today: string,
): Curriculum {
  const units = unitsOf(words);
  const byDay = new Map(units.map((unit) => [unit.day, unit.words]));
  const now = todaysUnits(units, history, today);
  const states = days.map((each): DayState => {
    const list = byDay.get(each.day) ?? [];
    return { ...each, words: list.length, seen: list.filter(({ word_id }) => history.has(word_id)).length };
  });
  // 오늘 볼 것을 뺀, 앞으로 새 낱말이 남은 하루치마다 하루씩 걸린다.
  const dateOf = new Map(now.map(({ day }) => [day, today]));
  let rest = 0;
  for (const { day, words: all, seen } of states) if (!dateOf.has(day) && seen < all) dateOf.set(day, addDays(today, (rest += 1)));
  return {
    days: states,
    stages: DECKS.flatMap((deck): StageState[] => {
      const mine = states.filter((each) => each.deck === deck);
      if (mine.length === 0) return [];
      const dates = mine.flatMap(({ day }) => dateOf.get(day) ?? []);
      return [{
        deck, days: mine, finished: mine.filter(({ seen, words: all }) => seen === all).length,
        from: dates[0] ?? null, until: dates.at(-1) ?? null,
      }];
    }),
    now: now.map(({ day }) => day),
    lastDay: now.length > 0 ? addDays(today, rest) : null,
  };
}

/**
 * 고른 날에 끝나려면 며칠짜리여야 하는가. 이미 본 만큼은 빼고, 남은 것을 남은 날에 나눈다. 본 자리가 하루치의
 * 가운데에 걸리면 하루쯤 어긋나므로, 가까운 날수를 견주어 가장 맞는 것을 고른다.
 */
export function paceToEnd(
  { days, from }: StageState, date: string, stageWith: (pace: number) => StageState | undefined,
): number {
  const all = days.reduce((sum, { words }) => sum + words, 0);
  const left = all - days.reduce((sum, { seen }) => sum + seen, 0);
  const wanted = daysBetween(from ?? date, date) + 1;
  const guess = (wanted * all) / Math.max(1, left);
  let best = { pace: toPace(guess), gap: Infinity };
  for (const step of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
    const pace = toPace(guess + step);
    const until = stageWith(pace)?.until;
    const gap = until ? Math.abs(daysBetween(date, until)) : Infinity;
    if (gap < best.gap) best = { pace, gap };
    if (gap === 0) break;
  }
  return best.pace;
}

/** 오늘의 추천. 새 낱말은 약한 주제를 앞당기지 않고 커리큘럼의 순서대로 낸다. */
export function planJapanese({
  words, topics, history, today, proof,
}: {
  words: readonly Word[];
  topics: Topics;
  history: History;
  today: string;
  proof: Proof;
}): Plan {
  // 하지 않는 단계에서 전에 배운 것도 복습은 계속한다.
  const returning = findReturning({ words, topics, history, today, proof });
  const units = unitsOf(words);
  const now = todaysUnits(units, history, today);
  const todays = now.flatMap(({ words: list }) => list);
  const isLeft = ({ word_id }: Word) => !history.has(word_id);
  const mine = todays.filter(isLeft);
  const chosen = new Set(mine);
  // 몫을 마치고 더 풀면 다음 하루치의 앞부분이 나온다.
  const later = units.flatMap(({ words: list }) => list).filter((word) => isLeft(word) && !chosen.has(word));

  const solved = doneToday(history, today);
  // 급수마다 하루 양이 다르다. 지금 하는 급수를 따른다.
  const daily = (now[0] ?? units.at(-1))?.words.length ?? 1;
  const most = mostReviews(daily);
  const slow = paceFor(returning.reviews.length + solved.reviews, most);
  const seenToday = todays.filter(({ word_id }) => {
    const study = history.get(word_id);
    return study !== undefined && answeredOn(study, today);
  }).length;
  const mostFresh = slow === "all" ? todays.length : slow === "half" ? Math.ceil(todays.length / 2) : 0;
  return arrange({
    returning,
    fresh: [...mine, ...later].map((word) => ({ word, reason: { kind: "new" } })),
    reviewsLeft: Math.min(returning.reviews.length, Math.max(0, most - solved.reviews)),
    freshLeft: Math.min(mine.length, Math.max(0, mostFresh - seenToday)),
    extra: Math.min(daily, 30),
    solved: solved.reviews + solved.fresh,
    later: proof.later.size,
    pace: slow,
  });
}
