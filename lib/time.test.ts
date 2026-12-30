import { expect, test } from "vitest";
import { dateLabel } from "./time";

test("한 해가 넘게 남은 날짜에만 해를 적는다", () => {
  expect(dateLabel("2027-01-28", "2026-12-30")).toBe("1월 28일");
  expect(dateLabel("2027-12-29", "2026-12-30")).toBe("12월 29일");
  expect(dateLabel("2027-12-30", "2026-12-30")).toBe("2027년 12월 30일");
});
