import { expect, test } from "vitest";
import { createClock } from "./clock";

const SERVER = Date.parse("2026-12-28T00:00:00Z");
const date = new Date(SERVER).toUTCString();

function device(ahead: number, saved: string | null = null) {
  const kept = { value: saved };
  const now = SERVER + ahead;
  const clock = createClock(() => now, { read: () => kept.value, write: (value) => (kept.value = value) });
  return { clock, now, kept };
}

test("서버와 1분 이상 다르면 맞추고, 그보다 작으면 그대로 쓴다", () => {
  for (const ahead of [2 * 3_600_000, -3 * 60_000, 61_000]) {
    const { clock, now } = device(ahead);
    expect(clock.now()).toBe(now);
    clock.observe(date, now, now);
    expect(Math.abs(clock.now() - SERVER)).toBeLessThan(1_000);
  }
  for (const ahead of [0, 58_000, -58_000]) {
    const { clock, now, kept } = device(ahead);
    clock.observe(date, now, now);
    expect([clock.now(), kept.value]).toEqual([now, null]);
  }
});

test("잰 차이는 앱을 다시 열어도 쓰고, 시계가 맞으면 지운다", () => {
  const { clock, now, kept } = device(600_000);
  clock.observe(date, now, now);
  expect(Math.abs(device(600_000, kept.value).clock.now() - SERVER)).toBeLessThan(1_000);
  const fixed = device(0, kept.value);
  fixed.clock.observe(date, fixed.now, fixed.now);
  expect(fixed.clock.now()).toBe(fixed.now);
  expect(fixed.kept.value).toBe("0");
});

test("늦게 온 답, 시각이 없는 답, 망가진 값은 쓰지 않는다", () => {
  const { clock, now } = device(600_000, "x");
  clock.observe(date, now - 11_000, now);
  clock.observe(null, now, now);
  clock.observe("어제", now, now);
  clock.observe(date, now, now - 1);
  expect(clock.now()).toBe(now);
});
