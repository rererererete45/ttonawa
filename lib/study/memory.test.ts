import { describe, expect, test } from "vitest";
import { sampleLog } from "@/lib/logs/fixture";
import type { LogEntry } from "@/lib/logs/rules";
import { addDays, weekdayOf } from "@/lib/time";
import type { Word } from "@/lib/words/rules";
import { historyOf } from "./history";
import { curveOf, dueDays, levelOf, memoryOf, nextDays } from "./memory";
import { scheduleOf, type Schedule } from "./schedule";

const log = (day: string, word_id: string, changes: Partial<LogEntry> = {}) =>
  sampleLog({ answered_at: `${day}T09:00:00.000+09:00`, word_id, ...changes });
const words = (...ids: string[]) => ids.map((word_id) => ({ word_id, archived: false }) as Word);
const stable = (stability: number) => ({ stability }) as Schedule;

test("외운 정도는 1주와 3주에서 나뉜다", () => {
  expect([0, 6.9, 7, 20.9, 21, 300].map((days) => levelOf(stable(days)))).toEqual([
    "short", "short", "middle", "middle", "long", "long",
  ]);
});

describe("단어장 전체", () => {
  const history = historyOf([
    log("2026-12-20", "A-01-001"), log("2026-12-27", "A-01-002", { correct: false }),
    log("2026-12-28", "A-01-003"), log("2026-12-28", "A-09-009"),
  ]);
  const all = [...words("A-01-001", "A-01-002", "A-01-003", "A-01-004", "A-01-005")];

  test("보관한 단어와 시트에 없는 단어는 세지 않는다", () => {
    const { counts, seen, unseen } = memoryOf(history, all);
    expect({ seen, unseen }).toEqual({ seen: 3, unseen: 2 });
    expect(counts.long + counts.middle + counts.short).toBe(3);
    const archived = all.map((word) => ({ ...word, archived: word.word_id !== "A-01-001" }));
    expect(memoryOf(history, archived)).toMatchObject({ seen: 1, unseen: 0 });
  });

  test("지난 복습은 오늘로 세고, 범위 밖의 날은 세지 않는다", () => {
    const due = (id: string) => history.get(id)!.schedule.due;
    const last = [due("A-01-001"), due("A-01-002"), due("A-01-003")].sort().at(-1)!;
    // 모두 밀린 뒤에 보면 오늘에 다 모인다.
    const later = dueDays(history, all, addDays(last, 5), 7);
    expect(later.map(({ count }) => count)).toEqual([3, 0, 0, 0, 0, 0, 0]);
    expect(later.map(({ day }) => day)).toEqual(Array.from({ length: 7 }, (_, index) => addDays(last, 5 + index)));
    const today = dueDays(history, all, "2026-12-28", 400);
    for (const id of ["A-01-002", "A-01-003"]) {
      if (due(id) > "2026-12-28") expect(today.find(({ day }) => day === due(id))!.count).toBeGreaterThan(0);
    }
    expect(today.reduce((sum, { count }) => sum + count, 0)).toBe(3);
    expect(dueDays(history, all, "2026-12-20", 1)[0].count).toBe(0);
  });

  test("다시 나올 날은 가까운 날부터, 같은 단어는 한 번만 센다", () => {
    const days = nextDays(history, ["A-01-003", "A-01-002", "A-01-002", "A-01-004"]);
    expect(days.reduce((sum, { count }) => sum + count, 0)).toBe(2);
    expect(days.map(({ day }) => day)).toEqual(days.map(({ day }) => day).sort());
    expect(nextDays(history, [])).toEqual([]);
  });
});

test("잊어 가는 곡선은 100%에서 시작해 내려가고, 안정도만큼 지나면 90%가 된다", () => {
  const schedule = scheduleOf([{ day: "2026-12-01", grade: 3 }, { day: "2026-12-05", grade: 3 }]);
  const curve = curveOf(schedule, 60);
  expect(curve[0]).toEqual({ away: 0, recall: 1 });
  expect(curve.at(-1)!.away).toBe(60);
  expect(new Set(curve.map(({ away }) => away)).size).toBe(curve.length);
  for (const [index, { recall }] of curve.entries()) {
    if (index > 0) expect(recall).toBeLessThan(curve[index - 1].recall);
  }
  // 짧은 곡선에서도 같은 날이 두 번 나오지 않는다.
  expect(curveOf(schedule, 4).map(({ away }) => away)).toEqual([0, 1, 2, 3, 4]);
  const due = curveOf(schedule, Math.round(schedule.stability), 1).at(-1)!;
  // 안정도는 기억할 확률이 90%로 떨어질 때까지의 날 수다. 날로 반올림한 만큼만 다르다.
  expect(Math.abs(due.recall - 0.9)).toBeLessThan(0.01);
});

test("요일", () => {
  expect(["2026-12-27", "2026-12-28", "2027-01-01"].map(weekdayOf)).toEqual(["일", "월", "금"]);
});
