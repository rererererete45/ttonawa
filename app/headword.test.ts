import { expect, test } from "vitest";
import { headwordStyle } from "./headword";

const units = (text: string) => Number((headwordStyle(text) as Record<string, string>)["--units"]);

test("긴 글일수록 너비가 크고, 여러 낱말은 두 줄로 나눈 너비로 잰다", () => {
  expect(units("resume")).toBeLessThan(units("requirement"));
  // 한 낱말은 나누지 않는다. 두 낱말은 한 줄에 하나씩 놓은 것과 같다.
  expect(units("fakeword fakeword")).toBe(units("fakeword"));
  // "be"와 "admitted to"로 나눈다. 붙임표는 빈칸과 너비가 같고 나뉘지 않는다.
  expect(units("be admitted to")).toBe(units("admitted-to"));
  expect(units("a")).toBe(1);
});
