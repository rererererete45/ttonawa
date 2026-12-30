// 30일 커리큘럼 (명세서 6.6). 날짜가 아니라 배운 것을 보고 정하므로, 하루 쉬면 그만큼 뒤로 밀릴 뿐이다.
import { doneToday, answeredOn, arrange, findReturning, paceFor, type Plan } from "@/lib/study/today";
import type { History } from "@/lib/study/history";
import type { Proof } from "@/lib/study/proof";
import { addDays } from "@/lib/time";
import type { Word } from "@/lib/words/rules";
import type { Topics } from "@/lib/words/view";
import type { Pace } from "./pace";
import { COURSE_DAYS, type Kanji } from "./rules";

/**
 * 하루에 보는 복습은 이만큼까지다. 넘친 것은 다음 날로 미루고, 그만큼 새 낱말을 줄인다. 새 낱말의 몇 배로
 * 정하면 천천히 하는 사람의 복습이 먼저 막혀 커리큘럼이 끝나지 않는다.
 */
export const MOST_REVIEWS = 400;

/** 하루에 새로 보는 만큼. 같은 한자의 낱말은 나누지 않는다. */
export interface Unit {
  day: number;
  /** 그 일차를 나눈 것 가운데 몇 번째인지. 나누지 않으면 1 */
  part: number;
  words: readonly Word[];
}

/** 커리큘럼을 하루치로 나눈다. words는 번호 순이다. */
export function unitsOf(words: readonly Word[], pace: Pace): Unit[] {
  const parts = pace / COURSE_DAYS;
  const days = [...Map.groupBy(words.filter(({ archived }) => !archived), ({ day }) => day)].sort(([a], [b]) => a - b);
  return days.flatMap(([day, list]) => {
    const most = list.length / parts;
    const units: Word[][] = [[]];
    list.forEach((word, index) => {
      const isSame = index > 0 && list[index - 1].ja?.kanji === word.ja?.kanji;
      if (!isSame && index >= most * units.length && units.length < parts) units.push([]);
      units.at(-1)!.push(word);
    });
    return units.map((each, index) => ({ day, part: index + 1, words: each }));
  });
}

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

export interface DayState {
  day: number;
  topic: string;
  level: string;
  kanji: number;
  words: number;
  /** 한 번이라도 푼 낱말 */
  seen: number;
}

export interface Curriculum {
  days: readonly DayState[];
  /** 오늘 새로 보는 일차들. 모두 봤으면 비어 있다. */
  now: readonly number[];
  /** 이대로 하면 새 낱말을 모두 보는 날. 이미 다 봤으면 null */
  lastDay: string | null;
}

export function curriculumOf(
  words: readonly Word[], kanji: readonly Kanji[], history: History, today: string, pace: Pace,
): Curriculum {
  const byDay = Map.groupBy(words.filter(({ archived }) => !archived), ({ day }) => day);
  const kanjiByDay = Map.groupBy(kanji, ({ day }) => day);
  const units = unitsOf(words, pace);
  const now = todaysUnits(units, history, today);
  // 오늘 볼 것을 뺀, 앞으로 새 낱말이 남은 하루치마다 하루씩 걸린다.
  const rest = units.filter((unit) => !now.includes(unit) && unit.words.some(({ word_id }) => !history.has(word_id))).length;
  return {
    days: [...byDay].sort(([a], [b]) => a - b).map(([day, list]) => {
      const heads = kanjiByDay.get(day) ?? [];
      return {
        day, topic: heads[0]?.topic ?? "", level: heads[0]?.level ?? "", kanji: heads.length,
        words: list.length, seen: list.filter(({ word_id }) => history.has(word_id)).length,
      };
    }),
    now: [...new Set(now.map(({ day }) => day))],
    lastDay: now.length > 0 ? addDays(today, rest) : null,
  };
}

/** 오늘의 추천. 새 낱말은 약한 주제를 앞당기지 않고 커리큘럼의 순서대로 낸다. */
export function planJapanese({
  words, topics, history, today, pace, proof,
}: {
  words: readonly Word[];
  topics: Topics;
  history: History;
  today: string;
  pace: Pace;
  proof: Proof;
}): Plan {
  const returning = findReturning({ words, topics, history, today, proof });
  const units = unitsOf(words, pace);
  const todays = todaysUnits(units, history, today).flatMap(({ words: list }) => list);
  const isLeft = ({ word_id }: Word) => !history.has(word_id);
  const mine = todays.filter(isLeft);
  const chosen = new Set(mine);
  // 몫을 마치고 더 풀면 다음 하루치의 앞부분이 나온다.
  const later = units.flatMap(({ words: list }) => list).filter((word) => isLeft(word) && !chosen.has(word));

  const solved = doneToday(history, today);
  const daily = Math.max(1, Math.round(words.length / pace));
  const slow = paceFor(returning.reviews.length + solved.reviews, MOST_REVIEWS);
  const seenToday = todays.filter(({ word_id }) => {
    const study = history.get(word_id);
    return study !== undefined && answeredOn(study, today);
  }).length;
  const most = slow === "all" ? todays.length : slow === "half" ? Math.ceil(todays.length / 2) : 0;
  return arrange({
    returning,
    fresh: [...mine, ...later].map((word) => ({ word, reason: { kind: "new" } })),
    reviewsLeft: Math.min(returning.reviews.length, Math.max(0, MOST_REVIEWS - solved.reviews)),
    freshLeft: Math.min(mine.length, Math.max(0, most - seenToday)),
    extra: Math.min(daily, 30),
    solved: solved.reviews + solved.fresh,
    later: proof.later.size,
    pace: slow,
  });
}
