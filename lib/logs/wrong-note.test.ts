import { describe, expect, test } from "vitest";
import { sampleLog } from "./fixture";
import type { LogEntry } from "./rules";
import { wrongNote } from "./wrong-note";

const at = (day: number, time = "12:00:00.000") =>
  `2026-12-${String(day).padStart(2, "0")}T${time}+09:00`;
const right = (answered_at: string, more: Partial<LogEntry> = {}) => sampleLog({ answered_at, ...more });
const wrong = (answered_at: string, more: Partial<LogEntry> = {}) =>
  sampleLog({ answered_at, correct: false, ...more });
const ids = (entries: LogEntry[]) => wrongNote(entries).map(({ word_id }) => word_id);
const IN = ["A-01-001"];

/** 올라온 순서를 여러 가지로 바꿔도 결과가 같아야 한다. */
function orders<T>(items: T[]): T[][] {
  return items.length < 2
    ? [items]
    : items.flatMap((item, index) => orders(items.toSpliced(index, 1)).map((rest) => [item, ...rest]));
}

describe("들어가고 빠지기", () => {
  test.each<[string, LogEntry[], string[]]>([
    ["기록이 없음", [], []],
    ["맞히기만 함", [right(at(1)), right(at(2))], []],
    ["틀림", [wrong(at(1))], IN],
    ["다른 날 한 번 맞힘", [wrong(at(1)), right(at(2))], IN],
    ["서로 다른 날 두 번 맞힘", [wrong(at(1)), right(at(2)), right(at(3))], []],
    ["사이에 며칠이 비어도 두 번 맞히면 빠짐", [wrong(at(1)), right(at(5)), right(at(20))], []],
    ["틀린 날 맞히고 다음 날 맞힘", [wrong(at(1)), right(at(1, "13:00:00.000")), right(at(2))], []],
    ["같은 날 두 번 맞힘", [wrong(at(1)), right(at(2)), right(at(2, "13:00:00.000"))], IN],
    ["같은 날 두 번 맞힌 뒤 다른 날 맞힘", [wrong(at(1)), right(at(2)), right(at(2, "13:00:00.000")), right(at(3))], []],
    ["중간에 다시 틀림", [wrong(at(1)), right(at(2)), wrong(at(3)), right(at(4))], IN],
    ["다시 틀린 뒤 두 번 맞힘", [wrong(at(1)), right(at(2)), wrong(at(3)), right(at(4)), right(at(5))], []],
    ["빠진 뒤 또 틀림", [wrong(at(1)), right(at(2)), right(at(3)), wrong(at(4))], IN],
    ["틀리기 전에 맞힌 것은 세지 않음", [right(at(1)), wrong(at(2)), right(at(3))], IN],
  ])("%s", (_name, entries, expected) => {
    for (const order of orders(entries)) expect(ids(order)).toEqual(expected);
  });

  test("날짜는 한국 시간 자정에 바뀐다", () => {
    const before = right(at(2, "23:59:59.999"));
    expect(ids([wrong(at(1)), before, right(at(3, "00:00:00.000"))])).toEqual([]);
    // 세계 표준시로는 날이 바뀌지만 한국에서는 같은 날이다.
    expect(ids([wrong(at(1)), right(at(2, "08:59:59.999")), right(at(2, "09:00:00.000"))])).toEqual(IN);
  });
});

describe("무엇을 세는가", () => {
  test("다시 나온 문제와 틀린 것만 다시에서 맞힌 것은 세지 않는다", () => {
    const again = [2, 3, 4].map((attempt) => right(at(attempt), { attempt }));
    expect(ids([wrong(at(1)), ...again])).toEqual(IN);
    // 다시 푼 문제를 틀린 것도 새 오답이 아니다.
    expect(ids([right(at(1)), wrong(at(1), { attempt: 2 })])).toEqual([]);
    expect(wrongNote([wrong(at(1)), wrong(at(1), { attempt: 2 })])[0].misses).toBe(1);
  });

  test("겹친 log_id는 한 번만 센다", () => {
    const miss = wrong(at(1));
    expect(wrongNote([miss, { ...miss }, miss])).toEqual([
      { word_id: "A-01-001", misses: 1, missedAt: Date.parse(at(1)), rightDay: null },
    ]);
  });

  test("카드에서 모름은 넣고, 가져온 기록은 뺀다", () => {
    expect(ids([wrong(at(1), { q_type: "card" })])).toEqual(IN);
    expect(ids([wrong(at(1), { q_type: "import" })])).toEqual([]);
  });

  test("두 기기의 기록이 섞이고 늦게 올라와도 푼 시각 순서로 계산한다", () => {
    const phone = { device: "android" } as const;
    const early = [wrong(at(1)), right(at(2), phone), right(at(3))];
    expect(ids(early)).toEqual([]);
    // 둘째 날과 셋째 날 사이에 다른 기기에서 틀린 기록이 나중에 올라왔다.
    expect(ids([...early, wrong(at(2, "20:00:00.000"), phone)])).toEqual(IN);
    // 빠진 뒤에 올라왔지만 첫 오답보다 먼저 푼 기록은 바꾸는 것이 없다.
    expect(ids([...early, right(at(1, "01:00:00.000"), phone)])).toEqual([]);
  });

  test("최근에 틀린 단어가 앞에 오고, 틀린 횟수를 센다", () => {
    const other = { word_id: "B-02-003" };
    expect(wrongNote([wrong(at(1)), wrong(at(4)), wrong(at(3), other), right(at(5), other)])).toEqual([
      { word_id: "A-01-001", misses: 2, missedAt: Date.parse(at(4)), rightDay: null },
      { word_id: "B-02-003", misses: 1, missedAt: Date.parse(at(3)), rightDay: "2026-12-05" },
    ]);
  });
});
