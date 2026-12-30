import { beforeEach, describe, expect, test } from "vitest";
import { TAB_COLUMNS, TAB_NAMES } from "../schema";
import { SheetsClient, type Cell } from "./client";
import { failure, FakeGoogle, timeout } from "./fake-google";
import { GUARDS, runSheetsInit } from "./init";

let google: FakeGoogle;
let output: string[];

const run = () =>
  runSheetsInit(new SheetsClient(google.config, google.http), (line) => output.push(line));
const writes = () => google.count("structure", "append", "update");
const headerOf = (name: (typeof TAB_NAMES)[number]): Cell[] => [...TAB_COLUMNS[name]];

beforeEach(() => {
  google = new FakeGoogle();
  google.addTab("시트1", [["남길 값"]]);
  output = [];
});

test("명세서 8장의 탭 11개다", () => {
  expect(TAB_NAMES).toEqual(["words", "logs", "states", "examples", "settings", "questions", "listening", "listening_questions", "japanese", "jlpt", "kanji"]);
});

test("탭, 머리글, 메모, 보호 범위를 요청 한 번으로 만들고 원래 탭은 그대로 둔다", async () => {
  expect(await run()).toBe(0);
  expect(writes()).toBe(1);
  expect([...google.tabs.keys()]).toEqual(["시트1", ...TAB_NAMES]);
  expect(google.tabs.get("시트1")!.values).toEqual([["남길 값"]]);
  for (const name of TAB_NAMES) {
    const { id, values, note, protections } = google.tabs.get(name)!;
    expect(values).toEqual([headerOf(name)]);
    expect(note).toBe(GUARDS[name]?.note ?? "");
    // 경고만 띄우고 막지 않는다. 막으면 앱도 쓰지 못할 수 있다.
    expect(protections).toEqual(
      name === "logs" ? [{ range: { sheetId: id }, warningOnly: true }] : [],
    );
  }
  expect(output.join("\n")).not.toContain(google.config.spreadsheetId);
});

test("두 번째 실행은 쓰기 요청을 보내지 않는다", async () => {
  await run();
  const before = structuredClone(google.tabs);
  google.requests.length = 0;
  expect(await run()).toBe(0);
  expect(writes()).toBe(0);
  expect(google.tabs).toEqual(before);
  expect(output.at(-1)).toContain("시트를 바꾸지 않았습니다");
});

test("없는 탭만 만들고 데이터가 있는 탭은 그대로 둔다", async () => {
  const words = [headerOf("words"), ["A-01-001", "A", 1, 1]];
  google.addTab("words", structuredClone(words));
  expect(await run()).toBe(0);
  expect(google.tabs.get("words")!.values).toEqual(words);
  expect(google.tabs.size).toBe(12);
});

describe("머리글이 다르면 아무것도 바꾸지 않고 멈춘다", () => {
  const expected = headerOf("words");
  test.each<[string, Cell[][], string]>([
    ["빠진 열", [expected.slice(0, -1)], "memo, archived"],
    ["더 있는 열", [[...expected, "추가"]], "추가"],
    ["바뀐 순서", [expected.toReversed()], "updated_at, archived"],
    ["빈칸", [["", ...expected.slice(1)]], "(빈칸), book"],
    ["빈 탭", [], "(비어 있음)"],
  ])("%s", async (_name, values, actual) => {
    google.addTab("words", values);
    const before = structuredClone(google.tabs);
    expect(await run()).toBe(1);
    expect(writes()).toBe(0);
    expect(google.tabs).toEqual(before);
    const text = output.join("\n");
    expect(text).toContain("words 탭의 머리글이 명세서와 다릅니다");
    expect(text.split("실제 머리글: ")[1]).toContain(actual);
    expect(output.at(-1)).toBe("시트를 바꾸지 않았습니다.");
  });

  test("대소문자만 다른 탭", async () => {
    google.addTab("Words");
    expect(await run()).toBe(1);
    expect(writes()).toBe(0);
    expect(output.join("\n")).toContain("대소문자만 다른 탭이 있습니다: Words");
  });
});

describe("logs의 메모와 보호 범위", () => {
  test("빠졌으면 다시 더하고 기록은 건드리지 않는다", async () => {
    await run();
    const logs = google.tabs.get("logs")!;
    logs.values.push(["log-1"]);
    logs.note = "";
    logs.protections = [];
    expect(await run()).toBe(0);
    const after = google.tabs.get("logs")!;
    expect(after.values).toEqual([headerOf("logs"), ["log-1"]]);
    expect(after.note).toBe(GUARDS.logs!.note);
    expect(after.protections).toHaveLength(1);
  });

  test("사용자가 바꾼 메모는 덮어쓰지 않는다", async () => {
    await run();
    google.tabs.get("logs")!.note = "내 메모";
    const before = writes();
    expect(await run()).toBe(0);
    expect(writes()).toBe(before);
    expect(google.tabs.get("logs")!.note).toBe("내 메모");
  });

  test("일부만 덮는 보호 범위는 탭 전체 보호로 보지 않는다", async () => {
    await run();
    const { id, protections } = google.tabs.get("logs")!;
    protections[0] = { range: { sheetId: id, startRowIndex: 0, endRowIndex: 1 } };
    expect(await run()).toBe(0);
    expect(google.tabs.get("logs")!.protections).toHaveLength(2);
  });
});

test.each([
  ["503", failure(503)],
  ["시간 초과", timeout],
])("만들어졌는지 모르면 다시 보내지 않고 재실행을 안내한다: %s", async (_name, interceptor) => {
  google.intercept("structure", interceptor);
  expect(await run()).toBe(1);
  expect(writes()).toBe(1);
  expect(output.at(-1)).toContain("같은 명령을 다시 실행해 주세요");
  expect(await run()).toBe(0);
  expect(google.tabs.size).toBe(12);
});
