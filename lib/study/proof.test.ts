// 단어는 지어낸 것이다.
import { describe, expect, test } from "vitest";
import { sampleLog } from "@/lib/logs/fixture";
import type { LogEntry } from "@/lib/logs/rules";
import { TOO_HARD } from "./config";
import { historyOf } from "./history";
import { proofOn } from "./proof";

const TODAY = "2026-12-28";
const [ONE, TWO] = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"];
let minute = 0;
const at = (changes: Partial<LogEntry> = {}, day = TODAY) =>
  sampleLog({ answered_at: `${day}T10:${String((minute += 1) % 60).padStart(2, "0")}:00.000+09:00`, ...changes });
const retry = (changes: Partial<LogEntry> = {}) => at({ attempt: 2, ...changes });
const miss = (changes: Partial<LogEntry> = {}) => at({ correct: false, ...changes });

/** 단어 하나의 오늘 */
function stateOf(...logs: LogEntry[]): "memorized" | "doubt" | "later" | "none" {
  const { memorized, doubts, later } = proofOn(logs, historyOf(logs), TODAY);
  const id = "A-01-001";
  return memorized.has(id) ? "memorized" : doubts.has(id) ? "doubt" : later.has(id) ? "later" : "none";
}

describe("처음 보는 단어", () => {
  test("보자마자 알면 외운 것이고, 한참 만에 맞히면 다른 유형으로 또 맞혀야 한다", () => {
    expect(stateOf(at({ grade: 4 }))).toBe("memorized");
    expect(stateOf(at())).toBe("doubt");
    expect(stateOf(at(), retry())).toBe("doubt");
    expect(stateOf(at(), retry({ q_type: "ko2en" }))).toBe("memorized");
    expect(stateOf(at({ response_ms: 9000, grade: 2 }), retry({ q_type: "ko2en", response_ms: 9000 }))).toBe("doubt");
  });

  test("틀렸으면 두 번 더 맞혀도 그 시험 안에서는 외운 것이 아니고, 다음 시험에서 떠올려야 한다", () => {
    const first = [miss({ session_id: ONE }), retry({ session_id: ONE, q_type: "ko2en" }), retry({ session_id: ONE })];
    expect(stateOf(...first)).toBe("doubt");
    expect(stateOf(...first, at({ session_id: TWO, response_ms: 9000, grade: 2 }))).toBe("doubt");
    expect(stateOf(...first, at({ session_id: TWO }))).toBe("memorized");
    expect(stateOf(...first, miss({ session_id: TWO }))).toBe("doubt");
  });

  test("너무 많이 틀리면 내일로 넘긴다", () => {
    const misses = Array.from({ length: TOO_HARD }, () => miss());
    expect(stateOf(...misses.slice(1))).toBe("doubt");
    expect(stateOf(...misses)).toBe("later");
  });
});

describe("전에 공부한 단어", () => {
  const before = at({}, "2026-12-26");
  test("며칠 지나 바로 떠올리면 외운 것이고, 겨우 떠올리면 한 번 더 본다", () => {
    expect(stateOf(before, at())).toBe("memorized");
    expect(stateOf(before, at({ response_ms: 9000, grade: 2 }))).toBe("doubt");
    expect(stateOf(before, at({ response_ms: 9000, grade: 2 }), retry())).toBe("memorized");
  });
  test("오늘 풀지 않았으면 오늘 외운 것으로도, 확인할 것으로도 세지 않는다", () => {
    expect(stateOf(before)).toBe("none");
  });
});

test("순서가 섞이거나 겹쳐도 같고, 카드와 가져온 기록, 못 쓴 철자는 보지 않는다", () => {
  const first = miss({ session_id: ONE });
  const logs = [first, retry({ session_id: ONE }), at({ session_id: TWO })];
  expect(stateOf(...logs.toReversed(), first)).toBe("memorized");
  expect(stateOf(at({ q_type: "card" }))).toBe("none");
  expect(stateOf(at({ q_type: "import" }))).toBe("none");
  expect(stateOf(at({ grade: 4 }), at({ q_type: "type", correct: false }))).toBe("memorized");
});

test("다음에 다르게 묻도록 마지막으로 물은 유형을 알려 준다", () => {
  const logs = [at(), retry(), at({ q_type: "ko2en", correct: false })];
  expect(proofOn(logs, historyOf(logs), TODAY).doubts.get("A-01-001")?.type).toBe("ko2en");
});
