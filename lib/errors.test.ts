import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { note, troubles, watchErrors } from "./errors";

let kept: Map<string, string>;
beforeEach(() => {
  kept = new Map();
  vi.stubGlobal("localStorage", { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => kept.set(key, value) });
  vi.stubGlobal("location", { pathname: "/words/A-01-001", search: "?q=비밀" });
});
afterEach(() => vi.unstubAllGlobals());

test("오류의 첫 줄과 화면의 주소만 적고, 주소의 검색어는 적지 않는다", () => {
  note(new TypeError("없는 값\n    at secret.js"));
  expect(troubles()).toEqual([{ at: expect.any(String), what: "TypeError: 없는 값", where: "/words/A-01-001" }]);
  expect(JSON.stringify([...kept])).not.toContain("비밀");
});

test("새것부터 스무 개만 남긴다", () => {
  for (let at = 1; at <= 25; at += 1) note(new Error(`${at}번째`));
  expect(troubles()).toHaveLength(20);
  expect(troubles()[0].what).toBe("Error: 25번째");
});

test("인터넷이 끊기거나 그만둔 것은 오류로 적지 않는다", () => {
  note(new TypeError("Failed to fetch"));
  note(new DOMException("그만둠", "AbortError"));
  note("");
  expect(troubles()).toEqual([]);
});

test("저장소가 막혔거나 내용이 깨졌어도 앱을 멈추지 않는다", () => {
  kept.set("ttonawa.errors", "{");
  expect(troubles()).toEqual([]);
  note(new Error("다시 적기"));
  expect(troubles()).toHaveLength(1);
  vi.stubGlobal("localStorage", { getItem: () => { throw new Error("막힘"); }, setItem: () => { throw new Error("막힘"); } });
  expect(troubles()).toEqual([]);
  expect(() => note(new Error("적지 못함"))).not.toThrow();
});

test("아무도 받지 않은 오류를 적고, 그만두면 적지 않는다", () => {
  vi.stubGlobal("window", new EventTarget());
  const stop = watchErrors();
  window.dispatchEvent(Object.assign(new Event("error"), { error: new Error("그리다 남") }));
  window.dispatchEvent(Object.assign(new Event("unhandledrejection"), { reason: new Error("기다리다 남") }));
  stop();
  window.dispatchEvent(Object.assign(new Event("error"), { error: new Error("그만둔 뒤") }));
  expect(troubles().map(({ what }) => what)).toEqual(["Error: 기다리다 남", "Error: 그리다 남"]);
});
