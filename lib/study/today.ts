// 오늘의 추천을 만든다 (명세서 6.3). 기록, 단어, 설정과 날짜가 같으면 어느 기기에서나 같다.
import type { Settings } from "@/lib/settings/rules";
import { placesOf, seenAt } from "@/lib/words/places";
import type { Word } from "@/lib/words/rules";
import { topicOf, type Topics } from "@/lib/words/view";
import { CHECKS_IN_SET, REVIEW_TIMES, SET_SIZE } from "./config";
import type { History, WordStudy } from "./history";
import {
  createTopicKey, reasonOf, recallToday, recentTally, scoreOf, topicStats, type Reason, type TopicStat,
} from "./priority";
import { NO_PROOF, type Proof } from "./proof";

export interface Pick {
  word: Word;
  reason: Reason;
}

export interface Plan {
  /** 오늘 외울 단어 수. 이미 본 것과 남은 것을 더한 것이다. */
  goal: number;
  /** 오늘 보고 외운 것까지 확인된 단어 수. 너무 어려워 내일로 넘긴 것도 넣는다. 어느 범위에서 풀었든 센다. */
  done: number;
  /** 그중 너무 많이 틀려 내일로 넘긴 수 */
  later: number;
  /** 오늘 몫에서 남은 수. 아직 안 본 것과, 봤지만 외웠는지 확인할 것이다. 0이면 마쳤다. */
  left: number;
  /** 오늘 몫에서 남은 단어 모두. 몫을 마쳤으면 더 풀 묶음이다. */
  waiting: readonly Pick[];
  /** 지금 시작하면 낼 단어. waiting에서 한 묶음이다. */
  picks: readonly Pick[];
  /** 복습일이 됐는데 오늘 아직 답하지 않은 단어 수 */
  overdue: number;
  /** 밀린 복습이 많아 새 단어를 줄였거나(half) 멈췄다(none). */
  fresh: "all" | "half" | "none";
}

const NONE_MISSED: ReadonlyMap<string, number> = new Map();

export const answeredOn = ({ tries }: WordStudy, day: string) =>
  tries.some((each) => each.day === day && !each.isImport);

/** 오늘 본 단어를 복습과 새 단어로 나눠 센다. 추천이 아니라 Day 범위로 본 것도 오늘 공부한 것이다. */
export function doneToday(history: History, today: string): { reviews: number; fresh: number } {
  let [reviews, fresh] = [0, 0];
  for (const study of history.values()) {
    if (!answeredOn(study, today)) continue;
    if (study.tries.some(({ day }) => day < today)) reviews += 1;
    else fresh += 1;
  }
  return { reviews, fresh };
}

/** 두 묶음을 고르게 섞는다. 저마다의 순서는 지켜서, 중간에 그만둬도 급한 것은 이미 봤다. */
function interleave<T>(...groups: readonly (readonly T[])[]): T[] {
  return groups
    .flatMap((group) => group.map((item, index) => ({ item, at: (index + 0.5) / group.length })))
    .sort((a, b) => a.at - b.at)
    .map(({ item }) => item);
}

/**
 * 한 묶음에 확인할 단어를 섞는다. 방금 앞 묶음에서 본 단어가 곧바로 나오지 않게 3분의 1이 지난 뒤부터 넣는다.
 * 볼 단어가 모자라면 확인할 단어로 채운다.
 */
function mixChecks(unseen: readonly Pick[], checks: readonly Pick[]): Pick[] {
  const few = Math.min(checks.length, Math.max(CHECKS_IN_SET, SET_SIZE - unseen.length));
  const front = unseen.slice(0, SET_SIZE - few);
  const free = Math.floor(front.length / 3);
  return [...front.slice(0, free), ...interleave(front.slice(free), checks.slice(0, few))];
}

const inBookOrder = (a: Word, b: Word): number =>
  a.book === b.book ? a.day - b.day || a.no - b.no : a.book < b.book ? -1 : 1;

/** 다시 볼 것들. 새 단어를 고르는 방법만 언어마다 다르다. */
export interface Returning {
  /** 급한 순 */
  reviews: readonly Pick[];
  /** 오늘 봤지만 외웠는지 확인할 단어. 본 지 오래된 순 */
  checks: readonly Pick[];
  /** 복습일이 됐는데 오늘 아직 답하지 않은 단어 수 */
  overdue: number;
  /** 본 적이 없는 단어 */
  unseen: readonly Word[];
  topicOfWord: (word: Word) => TopicStat | undefined;
}

export function findReturning({
  words, topics, history, today, missed = NONE_MISSED, proof = NO_PROOF,
}: {
  words: readonly Word[];
  topics: Topics;
  history: History;
  today: string;
  missed?: ReadonlyMap<string, number>;
  proof?: Proof;
}): Returning {
  const topicKey = createTopicKey(words, topics);
  const stats = topicStats(history, topicKey, today);
  const topicOfWord = ({ word_id }: Word) => stats.byKey.get(topicKey(word_id));
  const reviews: (Pick & { priority: number })[] = [];
  const checks: (Pick & { time: number })[] = [];
  const unseen: Word[] = [];
  let overdue = 0;

  // words는 책, Day, 번호 순이고 정렬은 같은 값의 순서를 지킨다. 그래서 점수가 같으면 책 순서가 된다.
  for (const word of words) {
    if (word.archived) continue;
    const study = history.get(word.word_id);
    if (!study) {
      unseen.push(word);
      continue;
    }
    const topic = topicOfWord(word);
    const wanted = isWanted(study, missed.get(word.word_id));
    const doubt = proof.doubts.get(word.word_id);
    if (doubt) checks.push({ word, reason: { kind: "check" }, time: doubt.time });
    if (doubt || answeredOn(study, today)) continue;
    // 오답노트에 있어도 복습일까지 기다린다. 틀린 단어의 복습일은 바로 다음 날이고, 그보다 자주 보면
    // 정작 잊을 때가 된 단어가 밀린다.
    const isDue = study.schedule.due <= today;
    if (isDue) overdue += 1;
    else if (!wanted) continue;
    const tally = recentTally(study, today);
    const score = scoreOf(recallToday(study, today), tally, topic ?? { attempts: 0, wrongs: 0 });
    const reason: Reason = wanted
      ? { kind: "practice" }
      : reasonOf(score, {
          isDue, tally, topic: { name: topicOf(word, topics).trim(), isWeak: topic?.isWeak ?? false },
        });
    // 점수는 1을 넘지 않는다.
    reviews.push({ word, reason, priority: score.priority + (wanted ? 1 : 0) });
  }
  reviews.sort((a, b) => b.priority - a.priority);
  // 본 지 오래된 것부터 확인한다. 시간이 지나고도 떠올라야 외운 것이다.
  checks.sort((a, b) => a.time - b.time);
  const toPick = ({ word, reason }: Pick): Pick => ({ word, reason });
  return { reviews: reviews.map(toPick), checks: checks.map(toPick), overdue, unseen, topicOfWord };
}

/** 실전 문제에서 틀린 뒤로 답한 적이 없는가 */
const isWanted = (study: WordStudy | undefined, missedAt: number | undefined): boolean =>
  missedAt !== undefined && !study?.tries.some(({ time, isImport }) => time > missedAt && !isImport);

/** 다시 볼 것과 새 단어로 오늘 몫과 다음 묶음을 만든다. */
export function arrange({
  returning: { reviews, checks, overdue }, fresh, reviewsLeft, freshLeft, extra, solved, later, pace,
}: {
  returning: Returning;
  /** 낼 순서대로 */
  fresh: readonly Pick[];
  /** 오늘 몫에서 남은 복습과 새 단어의 수 */
  reviewsLeft: number;
  freshLeft: number;
  /** 몫을 마쳤을 때 더 풀 수 */
  extra: number;
  /** 오늘 이미 본 단어의 수 */
  solved: number;
  later: number;
  pace: Plan["fresh"];
}): Plan {
  const left = reviewsLeft + freshLeft + checks.length;
  const done = Math.max(0, solved - checks.length);
  // 몫을 마쳤으면 한 묶음을 더 만든다. 밀린 복습이 있으면 그것부터다.
  const more = Math.min(reviews.length, extra);
  const [takeReviews, takeFresh] = left > 0 ? [reviewsLeft, freshLeft] : [more, Math.min(fresh.length, extra - more)];
  const taken = [reviews.slice(0, takeReviews), fresh.slice(0, takeFresh)];
  // 실전 문제에서 몰랐던 단어는 문장이 기억에 남아 있을 때 맨 먼저 본다.
  const unseen = [
    ...taken.flat().filter(({ reason }) => reason.kind === "practice"),
    ...interleave(...taken.map((group) => group.filter(({ reason }) => reason.kind !== "practice"))),
  ];
  return {
    goal: done + left, done, later, left, overdue, fresh: pace,
    waiting: [...unseen, ...checks], picks: mixChecks(unseen, checks),
  };
}

/** 복습이 밀리면 새 단어부터 줄인다. 새 단어를 그대로 두면 밀린 것이 계속 불어난다. */
export const paceFor = (load: number, most: number): Plan["fresh"] =>
  load <= most ? "all" : load <= most * 2 ? "half" : "none";

export function planToday({
  words, topics, history, settings, today, missed = NONE_MISSED, proof = NO_PROOF,
}: {
  words: readonly Word[];
  topics: Topics;
  history: History;
  settings: Settings;
  today: string;
  /** 실전 문제에서 틀린 단어와 그 시각. 그 뒤로 답한 적이 없으면 맨 먼저 낸다 (명세서 6.5). */
  missed?: ReadonlyMap<string, number>;
  /** 오늘 본 단어를 외웠는지. 확인되지 않은 단어는 오늘 몫에 남는다. */
  proof?: Proof;
}): Plan {
  const { dailyWords, books } = settings;
  const placeIn = (word: Word) => placesOf(word).find(({ book }) => books === null || books.includes(book));
  // 고른 책에 있으면 그 책의 뜻으로 낸다.
  const seen = words.map((word) => {
    const place = placeIn(word);
    return place ? seenAt(word, place) : word;
  });
  const returning = findReturning({ words: seen, topics, history, today, missed, proof });
  const fresh = returning.unseen.flatMap((word) => {
    const wanted = isWanted(undefined, missed.get(word.word_id));
    // 책 선택은 새 단어에만 쓴다. 실전 문제에서 틀린 단어는 고르지 않은 책에서도 낸다.
    if (!wanted && !placeIn(word)) return [];
    // 기록이 없는 주제와 평균 이하인 주제는 구분하지 않는다. 배우던 Day를 두고 건너뛰지 않게 한다.
    const topic = returning.topicOfWord(word);
    return [{ word, wanted, weakness: topic?.isWeak ? topic.weakness : 0 }];
  });
  // 다른 책과 합친 단어도 고른 책의 순서대로 낸다.
  fresh.sort((a, b) =>
    Number(b.wanted) - Number(a.wanted) || b.weakness - a.weakness || inBookOrder(a.word, b.word));

  const solved = doneToday(history, today);
  const mostReviews = dailyWords * REVIEW_TIMES;
  const pace = paceFor(returning.reviews.length + solved.reviews, mostReviews);
  const mostFresh = pace === "all" ? dailyWords : pace === "half" ? Math.ceil(dailyWords / 2) : 0;
  return arrange({
    returning,
    fresh: fresh.map(({ word, wanted }) => ({ word, reason: { kind: wanted ? "practice" : "new" } })),
    reviewsLeft: Math.min(returning.reviews.length, Math.max(0, mostReviews - solved.reviews)),
    freshLeft: Math.min(fresh.length, Math.max(0, mostFresh - solved.fresh)),
    extra: dailyWords,
    solved: solved.reviews + solved.fresh,
    later: proof.later.size,
    pace,
  });
}

const SUMMARY: Record<Reason["kind"], string> = {
  practice: "실전에서 틀린 단어",
  check: "외웠는지 확인할 단어",
  forgetting: "잊을 때가 된 단어",
  misses: "최근에 틀린 단어",
  topic: "약한 주제의 단어",
  note: "오답노트에 있는 단어",
  new: "새 단어",
};

/** 이유마다 몇 개인지. 문제를 풀기 전에는 단어를 보여 주지 않고 이것만 보인다. */
export function summarize(picks: readonly Pick[]): { kind: Reason["kind"]; label: string; count: number }[] {
  return (Object.keys(SUMMARY) as Reason["kind"][])
    .map((kind) => ({ kind, label: SUMMARY[kind], count: picks.filter(({ reason }) => reason.kind === kind).length }))
    .filter(({ count }) => count > 0);
}
