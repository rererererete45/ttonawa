import "server-only";
import type { LogEntry } from "@/lib/logs/rules";
import type { Settings } from "@/lib/settings/rules";
import { DEFAULT_WEIGHTS, toWeights, type Weights } from "@/lib/study/schedule";
import { ENOUGH, LEAST_GAIN, sequencesOf, type MemoryModel } from "@/lib/study/tune";
import { kstDay } from "@/lib/time";
import { readLogs } from "./logs";
import { loadSettings, saveSettings } from "./settings";
import type { SheetsClient } from "./sheets/client";

const DAY_MS = 24 * 60 * 60 * 1000;
/** 최근 것부터 이만큼만 쓴다. 더 많아도 결과는 거의 같고 시간만 걸린다. */
const MOST_ITEMS = 30_000;
/** 앞의 이만큼으로 맞춰 보고 나머지로 얼마나 잘 맞는지 잰다. */
const TRAIN_SHARE = 0.8;

async function allLogs(client: SheetsClient): Promise<LogEntry[]> {
  const entries: LogEntry[] = [];
  let [row, last] = [1, ""];
  for (;;) {
    const page = await readLogs(client, row, last);
    // 읽는 사이에 시트가 정렬되면 처음부터 다시 온다.
    if (page.reset) entries.length = 0;
    entries.push(...page.entries);
    if (!page.more) return entries;
    [row, last] = [page.row, page.last];
  }
}

/**
 * 내 기록으로 기억의 모양을 다시 맞춘다. FSRS를 만든 곳에서 내놓은 최적화 도구를 쓴다. 앞의 80%로 맞춘 값이 나머지
 * 20%를 지금 쓰는 값보다 잘 맞혔을 때만 바꾼다. 기록이 모자라면 아무것도 하지 않는다.
 */
export async function tuneMemory(client: SheetsClient, now: () => number = Date.now): Promise<Settings> {
  const [entries, settings] = await Promise.all([allLogs(client), loadSettings(client)]);
  // 서버에서 맞출 때만 읽는다. 이 도구가 없거나 돌지 않는 환경이어도 앱의 다른 기능은 그대로다.
  const { computeParameters, FSRSBinding, FSRSBindingItem, FSRSBindingReview } = await import("@open-spaced-repetition/binding");
  const items = sequencesOf(entries).flatMap((reviews, card) => reviews.slice(1).map((review, index) => ({
    card, time: review.time, away: (review.time - reviews[index].time) / DAY_MS,
    item: new FSRSBindingItem(reviews.slice(0, index + 2).map(({ time, grade }, at) =>
      new FSRSBindingReview(grade, at === 0 ? 0 : Math.max(0, time - reviews[at - 1].time) / DAY_MS))),
  }))).sort((a, b) => a.time - b.time).slice(-MOST_ITEMS);
  if (items.length < ENOUGH.reviews) return settings;

  type Items = typeof items;
  const fit = async (some: Items): Promise<Weights | null> => toWeights(await computeParameters(
    some.map(({ item }) => item), { modelVersion: "FSRS-7", enableShortTerm: true, cardIds: some.map(({ card }) => card) },
  ));
  const lossOf = (weights: Weights, some: Items) =>
    new FSRSBinding([...weights]).evaluate(some.map(({ item }) => item), some.map(({ card }) => card)).logLoss;

  const cut = Math.floor(items.length * TRAIN_SHARE);
  const [learned, held] = [items.slice(0, cut), items.slice(cut)];
  const current = settings.memoryModel?.weights ?? DEFAULT_WEIGHTS;
  const trial = await fit(learned);
  const before = lossOf(current, held);
  const after = trial ? lossOf(trial, held) : before;
  const better = after < before * LEAST_GAIN ? await fit(items) : null;
  const model: MemoryModel = {
    weights: better ?? settings.memoryModel?.weights ?? null,
    day: kstDay(now()), reviews: items.length, before, after,
  };
  return saveSettings(client, { memoryModel: model });
}
