import { expect, test } from "vitest";
import { sampleLog } from "@/lib/logs/fixture";
import type { LogEntry } from "@/lib/logs/rules";
import { practiceHistoryOf } from "@/lib/practice/history";
import { dayLabel } from "@/lib/time";
import type { Word } from "@/lib/words/rules";
import { historyOf } from "./history";
import { countByDay, depthOf, mostMissed, recentDays, streakOf } from "./stats";

const log = (day: string, changes: Partial<LogEntry> = {}) =>
  sampleLog({ answered_at: `2026-${day}T00:30:00.000+09:00`, ...changes });
const daysOf = (...logs: LogEntry[]) => countByDay(historyOf(logs));

test("연속 학습일은 오늘 아직 안 풀었으면 어제까지로 센다", () => {
  const days = daysOf(log("12-25"), log("12-27"), log("12-28"));
  expect(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-26"].map((day) => streakOf(days, day))).toEqual([2, 2, 0, 1]);
  expect(streakOf(daysOf(), "2026-12-28")).toBe(0);
  // 해가 바뀌어도 이어진다. 가져온 기록은 공부한 날이 아니다.
  const year = daysOf(log("12-31"), sampleLog({ answered_at: "2027-01-01T08:59:00.000+09:00" }), log("12-30", { q_type: "import" }));
  expect(streakOf(year, "2027-01-01")).toBe(2);
});

test("날짜별 학습량은 첫 시도만 세고 쉰 날은 0이다", () => {
  const days = daysOf(log("12-28"), log("12-28", { correct: false }), log("12-28", { attempt: 2 }), log("12-26", { q_type: "card" }));
  expect(recentDays(days, "2026-12-28", 3)).toEqual([
    { day: "2026-12-28", count: 2, wrongs: 1 },
    { day: "2026-12-27", count: 0, wrongs: 0 },
    { day: "2026-12-26", count: 1, wrongs: 0 },
  ]);
  expect(dayLabel("2026-12-28")).toBe("12월 28일 (월)");
});

test("실전 문제만 푼 날도 공부한 날이고, 그날의 문제 수에 더한다", () => {
  const practice = (day: string, word_id: string, correct = true) =>
    log(day, { word_id, q_type: "part5", grade: null, correct });
  const logs = [log("12-28"), practice("12-28", "P-01-101", false), practice("12-27", "P-01-102")];
  // 단어의 상태에는 실전 문제가 섞이지 않는다.
  expect([...historyOf(logs).keys()]).toEqual(["A-01-001"]);
  const days = countByDay(historyOf(logs), practiceHistoryOf(logs));
  expect([days.get("2026-12-28"), streakOf(days, "2026-12-28")]).toEqual([{ day: "2026-12-28", count: 2, wrongs: 1 }, 2]);
});

test("찍었다고 한 문제는 한 번 푼 것으로 세고, 한 번에 맞힌 수에서 뺀다", () => {
  const practice = { word_id: "P-01-101", q_type: "part5", grade: null } as const;
  const logs = [log("12-28", { ...practice, attempt: 2, correct: false }), log("12-28", practice)];
  const days = countByDay(historyOf(logs), practiceHistoryOf(logs));
  expect([...days.values()]).toEqual([{ day: "2026-12-28", count: 1, wrongs: 1 }]);
});

test("달력의 칸은 많이 푼 날일수록 진하다", () => {
  expect([0, 1, 9, 10, 19, 20, 39, 40, 500].map(depthOf)).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4]);
});

test("자주 틀린 단어는 많이 틀린 순, 같으면 적게 푼 순이고 시트에 없는 단어는 뺀다", () => {
  const words = ["A-01-001", "A-01-002", "A-01-003", "A-01-004"].map((word_id) => ({ word_id }) as Word);
  const tries = (word_id: string, wrongs: number, rights: number) =>
    Array.from({ length: wrongs + rights }, (_, index) => log("12-20", { word_id, correct: index >= wrongs }));
  const history = historyOf([
    ...tries("A-01-001", 1, 3), ...tries("A-01-002", 2, 0), ...tries("A-01-003", 1, 0),
    ...tries("A-01-004", 0, 2), ...tries("A-09-009", 5, 0),
  ]);
  const found = mostMissed(history, words, 20).map(({ word }) => word.word_id);
  expect(found).toEqual(["A-01-002", "A-01-003", "A-01-001"]);
  expect(mostMissed(history, words, 1)).toHaveLength(1);
});
