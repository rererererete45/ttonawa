import { expect, test } from "vitest";
import { bytesBetween, steadyOf, trimClip } from "./clip";

const KBPS = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128];
/** 소리는 없고 모양만 맞는 mp3 조각. 44,100Hz, 128kbps면 딱 떨어지지 않아 417이나 418바이트다. */
function frame({ kbps = 128, padded = false, tag = "", delay = 0 } = {}): Uint8Array {
  const bytes = new Uint8Array(Math.floor((144 * kbps * 1000) / 44100) + Number(padded)).fill(0x11);
  bytes.set([0xff, 0xfb, (KBPS.indexOf(kbps) << 4) | (padded ? 2 : 0), 0x04]);
  bytes.set([...tag].map((letter) => letter.charCodeAt(0)), 36);
  // 머리 조각에는 칸들이 다 있다고 적고, 앞에 덧붙은 소리의 수를 적는다.
  if (tag) bytes.set([0, 0, 0, 15], 40);
  if (tag) bytes.set([delay >> 4, (delay & 15) << 4, 0], 36 + 8 + 4 + 4 + 100 + 4 + 21);
  return bytes;
}
const join = (...parts: Uint8Array[]) => new Uint8Array(parts.flatMap((part) => [...part]));
/** 섞어서 평균을 맞추면 스물다섯에 하나쯤만 417이다. */
const mixed = (count: number) => Array.from({ length: count }, (_, at) => frame({ padded: Math.floor((at + 1) * 0.95918) > Math.floor(at * 0.95918) }));
const plain = (count: number) => Array.from({ length: count }, () => frame());
const FRAME_SECONDS = 1152 / 44100;

test("조각의 크기를 섞는 음원과 늘 같은 음원의 속도를 가려 센다", () => {
  expect(steadyOf(join(...mixed(30)))!.bytesPerSecond).toBeCloseTo(16000, 6);
  expect(steadyOf(join(...plain(30)))!.bytesPerSecond).toBeCloseTo(417 / FRAME_SECONDS, 6);
});

test("머리 조각에 적힌 빈 소리만큼 건너뛰고 센다", () => {
  const steady = steadyOf(join(frame({ tag: "Info", delay: 576 }), ...mixed(30)))!;
  expect([steady.first, steady.skip]).toEqual([417, (576 + 529) / 44100]);
  // 비트레이트가 바뀌는 음원은 앞부분만 봐도 안다.
  expect(steadyOf(join(frame({ tag: "Xing" }), ...mixed(30)))).toBeNull();
  expect(steadyOf(join(frame(), frame({ kbps: 96 })))).toBeNull();
  expect(steadyOf(new Uint8Array(5000))).toBeNull();
});

test.each([["섞는", mixed], ["늘 같은", plain]] as const)("%s 음원의 뒤쪽을 잘라도 첫 조각의 시각이 맞다", (_, make) => {
  const frames = make(12_000);
  const all = join(frame({ tag: "Info", delay: 576 }), ...frames);
  const steady = steadyOf(all.subarray(0, 16_384))!;
  const { bytes: [first, last], at } = bytesBetween(steady, 280, 290);
  const { audio, offset } = trimClip(all.slice(first, last + 1), at)!;
  // 잘린 자리의 조각은 버리고, 온전한 첫 조각부터 남긴다.
  const index = Math.round((offset + steady.skip) / FRAME_SECONDS);
  expect(offset + steady.skip).toBeCloseTo(index * FRAME_SECONDS, 3);
  const start = 417 + frames.slice(0, index).reduce((sum, { length }) => sum + length, 0);
  expect(audio).toEqual(all.slice(start, start + audio.length));
  expect(offset).toBeGreaterThan(279.99);
  expect(offset).toBeLessThan(280.05);
  expect(offset + (audio.length / 417.9) * FRAME_SECONDS).toBeGreaterThan(289.9);
});

test("맨 앞은 처음부터 받고, 조각을 찾지 못하면 전체를 받게 한다", () => {
  const steady = steadyOf(join(...mixed(30)))!;
  expect(bytesBetween(steady, 0, 1).bytes[0]).toBe(0);
  expect(trimClip(new Uint8Array(4000), 0)).toBeNull();
  // 앞부분에서는 몰랐지만 뒤에서 비트레이트가 바뀌는 음원
  expect(trimClip(join(...mixed(5), frame({ kbps: 96 }), ...mixed(5)), 10)).toBeNull();
});
