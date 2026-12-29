// 오늘의 추천을 만든다 (명세서 6.3). 기록, 단어, 설정과 날짜가 같으면 어느 기기에서나 같다.
import type { Settings } from "@/lib/settings/rules";
import { placesOf, seenAt } from "@/lib/words/places";
import type { Word } from "@/lib/words/rules";
import { topicOf, type Topics } from "@/lib/words/view";
import { MAX_OVERDUE, REVIEW_PERCENT } from "./config";
import type { History, WordStudy } from "./history";
import {
  createTopicKey, reasonOf, recallToday, recentTally, scoreOf, topicStats, type Reason,
} from "./priority";

export interface Pick {
  word: Word;
  reason: Reason;
}

export interface Plan {
  /** 하루 단어 수 */
  goal: number;
  /** 오늘 추천으로 이미 푼 단어 수 */
  done: number;
  /** 오늘 몫에서 남은 수. 0이면 마쳤다. */
  left: number;
  /** 지금 시작하면 낼 단어. 복습을 급한 순으로 먼저, 그다음 새 단어. 몫을 마쳤으면 더 풀 묶음이다. */
  picks: readonly Pick[];
  /** 복습일이 됐는데 오늘 아직 답하지 않은 단어 수 */
  overdue: number;
  /** 밀린 복습이 많아 새 단어를 멈췄다. */
  reviewsOnly: boolean;
}

const NONE_MISSED: ReadonlyMap<string, number> = new Map();

const answeredOn = ({ tries }: WordStudy, day: string) =>
  tries.some((each) => each.day === day && !each.isImport);

/** 오늘 추천으로 푼 단어를 복습과 새 단어로 나눠 센다. 처음 푼 기록이 오늘의 추천이면 새 단어였다. */
export function doneToday(history: History, today: string): { reviews: number; fresh: number } {
  let [reviews, fresh] = [0, 0];
  for (const { tries } of history.values()) {
    const index = tries.findIndex(({ day, scope }) => day === today && scope === "today");
    if (index === 0) fresh += 1;
    else if (index > 0) reviews += 1;
  }
  return { reviews, fresh };
}

const inBookOrder = (a: Word, b: Word): number =>
  a.book === b.book ? a.day - b.day || a.no - b.no : a.book < b.book ? -1 : 1;

export function planToday({
  words, topics, history, settings, today, missed = NONE_MISSED,
}: {
  words: readonly Word[];
  topics: Topics;
  history: History;
  settings: Settings;
  today: string;
  /** 실전 문제에서 틀린 단어와 그 시각. 그 뒤로 답한 적이 없으면 맨 먼저 낸다 (명세서 6.5). */
  missed?: ReadonlyMap<string, number>;
}): Plan {
  const topicKey = createTopicKey(words, topics);
  const stats = topicStats(history, topicKey, today);
  const reviews: (Pick & { priority: number })[] = [];
  const fresh: { word: Word; weakness: number; wanted: boolean }[] = [];
  let overdue = 0;

  // words는 책, Day, 번호 순이고 정렬은 같은 값의 순서를 지킨다. 그래서 점수가 같으면 책 순서가 된다.
  for (const each of words) {
    if (each.archived) continue;
    // 고른 책에 있으면 그 책의 뜻으로 낸다.
    const place = placesOf(each).find(({ book }) => settings.books === null || settings.books.includes(book));
    const word = place ? seenAt(each, place) : each;
    const topic = stats.byKey.get(topicKey(word.word_id));
    const study = history.get(word.word_id);
    const missedAt = missed.get(word.word_id);
    const wanted = missedAt !== undefined && !study?.tries.some(({ time, isImport }) => time > missedAt && !isImport);
    if (!study) {
      // 책 선택은 새 단어에만 쓴다. 실전 문제에서 틀린 단어는 고르지 않은 책에서도 낸다.
      if (place || wanted) {
        // 기록이 없는 주제와 평균 이하인 주제는 구분하지 않는다. 배우던 Day를 두고 건너뛰지 않게 한다.
        fresh.push({ word, weakness: topic?.isWeak ? topic.weakness : 0, wanted });
      }
      continue;
    }
    if (answeredOn(study, today)) continue;
    const isDue = study.schedule.due <= today;
    if (isDue) overdue += 1;
    else if (!study.note && !wanted) continue;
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
  // 다른 책과 합친 단어도 고른 책의 순서대로 낸다.
  fresh.sort((a, b) =>
    Number(b.wanted) - Number(a.wanted) || b.weakness - a.weakness || inBookOrder(a.word, b.word));

  const goal = settings.dailyWords;
  const solved = doneToday(history, today);
  const done = solved.reviews + solved.fresh;
  const left = Math.max(0, goal - done);
  // 몫을 마쳤으면 같은 규칙으로 처음부터 한 묶음을 더 만든다.
  const before = left > 0 ? solved : { reviews: 0, fresh: 0 };
  const size = left > 0 ? left : goal;
  const reviewGoal = Math.floor((goal * REVIEW_PERCENT) / 100);
  const reviewsOnly = overdue > MAX_OVERDUE;
  const freshCount = reviewsOnly ? 0 : fresh.length;

  let takeReviews = Math.min(Math.max(0, reviewGoal - before.reviews), size, reviews.length);
  let takeFresh = Math.min(Math.max(0, goal - reviewGoal - before.fresh), size, freshCount);
  // 한쪽이 모자라면 다른 쪽으로 채운다.
  takeReviews = Math.min(reviews.length, Math.max(takeReviews, size - takeFresh));
  takeFresh = Math.min(freshCount, size - takeReviews);

  return {
    goal, done, left, overdue, reviewsOnly,
    picks: [
      ...reviews.slice(0, takeReviews).map(({ word, reason }) => ({ word, reason })),
      ...fresh.slice(0, takeFresh).map(({ word, wanted }): Pick => ({
        word, reason: { kind: wanted ? "practice" : "new" },
      })),
    ],
  };
}

const SUMMARY: Record<Reason["kind"], string> = {
  practice: "실전에서 틀린 단어",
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
