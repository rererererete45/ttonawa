import { expect, test } from "vitest";
import { exactAudio, framesOf, toMp4 } from "./exact";

const KBPS = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
/** 소리는 없고 모양만 맞는 mp3 조각. 44,100Hz, 두 채널이다. */
function frame(kbps: number, tag = ""): Uint8Array {
  const bytes = new Uint8Array(Math.floor((144 * kbps * 1000) / 44100)).fill(0x11);
  bytes.set([0xff, 0xfb, KBPS.indexOf(kbps) << 4, 0x04]);
  bytes.set([...tag].map((letter) => letter.charCodeAt(0)), 36);
  return bytes;
}
const join = (...parts: Uint8Array[]) => new Uint8Array(parts.flatMap((part) => [...part]));

test("제목과 머리 조각을 빼고 소리 조각만 센다", () => {
  const title = new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 5, 1, 2, 3, 4, 5]);
  const frames = framesOf(join(title, frame(128, "Info"), frame(128), frame(128)))!;
  expect(frames).toMatchObject({ rate: 44100, samples: 1152, channels: 2, isVariable: false, sizes: [417, 417] });
  expect(frames.offsets).toEqual([15 + 417, 15 + 417 * 2]);
  // 가운데를 잘라 받으면 끝 조각이 모자랄 수 있다.
  expect(framesOf(join(frame(128), frame(192), frame(128).subarray(0, 100)))).toMatchObject({ isVariable: true, sizes: [417, 626] });
  expect(framesOf(new Uint8Array(3000))).toBeNull();
});

test("mp4에 조각의 크기와 자리를 적고 소리는 그대로 옮긴다", () => {
  const sound = join(frame(128), frame(192), frame(64));
  const mp4 = toMp4(sound, framesOf(sound)!);
  const view = new DataView(mp4.buffer);
  const find = (name: string) => String.fromCharCode(...mp4).indexOf(name);
  // 상자의 길이를 따라가면 끝에서 딱 끝난다.
  const names = [];
  let at = 0;
  for (; at < mp4.length; at += view.getUint32(at)) names.push(String.fromCharCode(...mp4.subarray(at + 4, at + 8)));
  expect([names, at]).toEqual([["ftyp", "moov", "mdat"], mp4.length]);
  expect([0, 1, 2].map((index) => view.getUint32(find("stsz") + 16 + index * 4))).toEqual([417, 626, 208]);
  const start = view.getUint32(find("stco") + 12);
  expect(mp4.subarray(start)).toEqual(sound);
});

test("비트레이트가 바뀌는 음원만 옮겨 담는다", async () => {
  const steady = new Blob([join(frame(128), frame(128)) as Uint8Array<ArrayBuffer>]);
  expect(await exactAudio(steady)).toBe(steady);
  expect((await exactAudio(new Blob([join(frame(128), frame(64)) as Uint8Array<ArrayBuffer>]))).type).toBe("audio/mp4");
  const other = new Blob(["소리가 아님"]);
  expect(await exactAudio(other)).toBe(other);
});
