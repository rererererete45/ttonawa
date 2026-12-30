import { describe, expect, test } from "vitest";
import { sampleLog } from "@/lib/logs/fixture";
import { historyOf } from "./history";
import { DEFAULT_WEIGHTS } from "./schedule";
import { countReviews, ENOUGH, isMemoryModel, sequencesOf, wantsTuning, type MemoryModel } from "./tune";

const model: MemoryModel = { weights: DEFAULT_WEIGHTS, day: "2027-01-01", reviews: 1000, before: 0.5, after: 0.45 };

describe("언제 맞추는가", () => {
  test("복습이 모자라면 하지 않고, 처음에는 모이는 대로 한다", () => {
    expect(wantsTuning({ reviews: ENOUGH.reviews - 1, days: 1000 }, null, "2027-01-01")).toBe(false);
    // 하루에 여러 번 푼 것만으로는 며칠 뒤를 알 수 없다.
    expect(wantsTuning({ reviews: 5000, days: ENOUGH.days - 1 }, null, "2027-01-01")).toBe(false);
    expect(wantsTuning({ ...ENOUGH }, null, "2027-01-01")).toBe(true);
  });

  test("반이 더 늘었거나, 한 달이 지나고 조금이라도 늘었으면 다시 한다", () => {
    const wants = (reviews: number, today: string) => wantsTuning({ reviews, days: 500 }, model, today);
    expect([wants(1499, "2027-01-10"), wants(1500, "2027-01-02")]).toEqual([false, true]);
    expect([wants(1100, "2027-01-30"), wants(1100, "2027-01-31"), wants(1099, "2027-12-31")]).toEqual([false, true, false]);
  });
});

test("처음 본 것을 뺀 답과, 그 가운데 다른 날에 푼 것을 센다", () => {
  const log = (at: string, changes = {}) => sampleLog({ answered_at: `2026-12-${at}:00.000+09:00`, ...changes });
  const entries = [
    log("20T09:00", { correct: false, grade: 1 }), log("20T09:01", { attempt: 2, grade: null }), log("21T09:00"), log("21T10:00"),
    log("20T09:00", { word_id: "A-01-002" }),
  ];
  expect(countReviews(historyOf(entries))).toEqual({ reviews: 3, days: 1 });
  // 하나뿐인 단어로는 배울 것이 없다. 답을 본 시험에서 다시 맞힌 것은 2다.
  expect(sequencesOf(entries).map((each) => each.map(({ grade }) => grade))).toEqual([[1, 2, 3, 3]]);
});

test("시트에 잘못 적힌 것은 쓰지 않는다", () => {
  expect(isMemoryModel(model)).toBe(true);
  expect(isMemoryModel({ ...model, weights: null })).toBe(true);
  for (const wrong of [null, {}, { ...model, weights: [1, 2, 3] }, { ...model, day: "어제" }, { ...model, reviews: 0 }, { ...model, after: "0.4" }]) {
    expect(isMemoryModel(wrong)).toBe(false);
  }
});
