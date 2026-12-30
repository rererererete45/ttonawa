// 무엇을 먼저 볼지 점수를 매기고 이유를 붙인다 (명세서 6.2, 6.4).
import { addDays } from "@/lib/time";
import { parseWordId, type Word } from "@/lib/words/rules";
import { hasDayTopic, type Topics } from "@/lib/words/view";
import { RECENT_DAYS, SMOOTHING, TOPIC, WEIGHTS } from "./config";
import type { History, WordStudy } from "./history";
import { recallOn } from "./schedule";

/** 최근 시험의 첫 시도 수와 그중 틀린 수 */
export interface Tally {
  attempts: number;
  wrongs: number;
}

/** (오답 수 + 1) / (시도 수 + 2). 단어의 오답과 내 평균을 이 식으로 낸다. */
export const missRate = ({ attempts, wrongs }: Tally): number =>
  (wrongs + SMOOTHING.wrongs) / (attempts + SMOOTHING.attempts);

/** 오늘을 넣어 최근 30일. 하루가 바뀔 때만 달라지므로 어느 기기에서나 같다. */
export function recentTally({ tries }: WordStudy, today: string): Tally {
  const from = addDays(today, 1 - RECENT_DAYS);
  const recent = tries.filter(({ isQuiz, day }) => isQuiz && day >= from && day <= today);
  return { attempts: recent.length, wrongs: recent.filter(({ correct }) => !correct).length };
}

/**
 * 주제를 가르는 열쇠. 교재의 단어는 Day로 묶는다 (명세서 3.2). 내 단어는 적어 둔 주제가
 * Day의 주제와 같으면 그 Day에, 아니면 주제끼리 묶는다. 시트에 더한 교재도 같다. 비밀과외에만 있는 단어는 주제가 없는
 * 단어로 묶는다.
 */
export function createTopicKey(words: readonly Word[], topics: Topics): (id: string) => string {
  const days = new Map([...topics].map(([day, topic]) => [topic, `${day}`]));
  const own = new Map(
    words.filter(({ book }) => !hasDayTopic(book)).map(({ word_id, topic }) => [word_id, topic.trim()]),
  );
  return (id) => {
    const key = parseWordId(id);
    if (key && hasDayTopic(key.book)) return `${key.day}`;
    const topic = own.get(id) ?? "";
    return days.get(topic) ?? `D ${topic}`;
  };
}

export interface TopicStat extends Tally {
  key: string;
  /** 약점. 클수록 약하다. */
  weakness: number;
  /** 넉넉히 풀어 봤고 내 평균보다 뚜렷이 약한가 */
  isWeak: boolean;
}

export interface TopicStats {
  /** 최근에 시험을 본 주제만 있다. */
  byKey: ReadonlyMap<string, TopicStat>;
  /** 모든 주제를 합쳐 같은 식으로 낸 값 */
  average: number;
}

export function topicStats(history: History, topicKey: (id: string) => string, today: string): TopicStats {
  const tallies = new Map<string, Tally>();
  const all: Tally = { attempts: 0, wrongs: 0 };
  for (const study of history.values()) {
    const { attempts, wrongs } = recentTally(study, today);
    if (attempts === 0) continue;
    const key = topicKey(study.word_id);
    const tally = tallies.get(key) ?? { attempts: 0, wrongs: 0 };
    tallies.set(key, { attempts: tally.attempts + attempts, wrongs: tally.wrongs + wrongs });
    all.attempts += attempts;
    all.wrongs += wrongs;
  }
  const average = missRate(all);
  return {
    average,
    byKey: new Map(
      [...tallies].map(([key, tally]) => {
        const weakness = (tally.wrongs + TOPIC.prior * average) / (tally.attempts + TOPIC.prior);
        return [key, { key, ...tally, weakness, isWeak: tally.attempts >= TOPIC.least && weakness >= average + TOPIC.margin }];
      }),
    ),
  };
}

export interface Score {
  forgetting: number;
  misses: number;
  topic: number;
  priority: number;
}

/** recall은 지금의 기억 확률, word는 최근 30일의 시도와 오답 수, weakness는 그 단어가 든 주제의 약점 */
export function scoreOf(recall: number, word: Tally, weakness: number): Score {
  const forgetting = 1 - recall;
  const misses = missRate(word);
  const priority =
    WEIGHTS.forgetting * forgetting + WEIGHTS.misses * misses + WEIGHTS.topic * weakness;
  return { forgetting, misses, topic: weakness, priority };
}

export type Reason =
  | { kind: "new" | "forgetting" | "note" | "practice" | "check" }
  | ({ kind: "misses" } & Tally)
  | { kind: "topic"; topic: string };

/**
 * 점수에 가장 크게 기여한 항목을 이유로 쓴다. 문구가 사실과 맞지 않는 항목은 건너뛰고 다음으로 큰 것을 쓴다.
 * - 망각: 복습일이 됐을 때만
 * - 오답: 최근에 틀린 적이 있을 때만
 * - 약점: 주제에 이름이 있고 내 평균보다 약할 때만
 * 모두 아니면 오답노트에 있어서 나온 단어다.
 */
export function reasonOf(
  score: Score,
  facts: { isDue: boolean; tally: Tally; topic: { name: string; isWeak: boolean } },
): Reason {
  const { isDue, tally, topic } = facts;
  const parts: { share: number; holds: boolean; reason: Reason }[] = [
    { share: WEIGHTS.forgetting * score.forgetting, holds: isDue, reason: { kind: "forgetting" } },
    { share: WEIGHTS.misses * score.misses, holds: tally.wrongs > 0, reason: { kind: "misses", ...tally } },
    {
      share: WEIGHTS.topic * score.topic,
      holds: topic.isWeak && topic.name !== "",
      reason: { kind: "topic", topic: topic.name },
    },
  ];
  const [largest] = parts.filter(({ holds }) => holds).sort((a, b) => b.share - a.share);
  return largest?.reason ?? { kind: "note" };
}

export function reasonText(reason: Reason): string {
  switch (reason.kind) {
    case "new": return "처음 보는 단어예요";
    case "forgetting": return "잊을 때가 됐어요";
    case "misses": return `최근 ${reason.attempts}번 중 ${reason.wrongs}번 틀렸어요`;
    case "topic": return `'${reason.topic}' 주제가 약해요`;
    case "note": return "오답노트에 있어요";
    case "practice": return "실전 문제에서 뜻을 몰라 틀렸어요";
    case "check": return "오늘 본 단어를 외웠는지 확인했어요";
  }
}

export const recallToday = ({ schedule }: WordStudy, today: string): number => recallOn(today, schedule);
