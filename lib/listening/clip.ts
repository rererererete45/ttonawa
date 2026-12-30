// 긴 음원에서 문제 하나에 필요한 부분만 받는다 (명세서 9장). 모두 순수 함수다.
// 비트레이트가 일정한 mp3는 시각에서 바이트의 자리를 바로 셈할 수 있다. 여러 교재의 문제를 섞어 풀 때, 문제마다
// 20MB까지 되는 음원을 다 받지 않고 그 20초만 받는다.
import { framesOf, type Frames } from "./exact";

/** 비트레이트가 일정한 음원에서 시각과 바이트를 잇는 값 */
export interface Steady {
  /** 첫 소리 조각의 자리 */
  first: number;
  bytesPerSecond: number;
  /** 브라우저가 앞에서 버리는 시간(초) */
  skip: number;
}

/**
 * 1초에 몇 바이트인가. 한 조각의 크기는 딱 떨어지지 않아서(44,100Hz, 128kbps면 417.96바이트) 만드는 프로그램이 418과
 * 417을 섞어 평균을 맞춘다. 그런데 섞지 않고 늘 417로 만드는 프로그램도 있다. 그런 음원을 128kbps로 세면 6분 뒤에
 * 1초 가까이 어긋난다.
 */
const speedOf = ({ kbps, sizes, samples, rate }: Pick<Frames, "kbps" | "sizes" | "samples" | "rate">): number => {
  const exact = (samples * kbps * 125) / rate;
  const isMixed = sizes.some((size) => size > Math.floor(exact));
  return ((isMixed ? exact : Math.floor(exact)) * rate) / samples;
};

/** 음원의 앞부분만 보고 정한다. 비트레이트가 바뀌거나 mp3가 아니면 null이고, 그런 음원은 전체를 받아야 한다. */
export function steadyOf(head: Uint8Array): Steady | null {
  const frames = framesOf(head);
  if (!frames || frames.isVariable) return null;
  return { first: frames.offsets[0], bytesPerSecond: speedOf(frames), skip: frames.skip / frames.rate };
}

/** from초부터 to초까지가 든 바이트의 자리와, 그 첫 바이트의 시각 */
export function bytesBetween({ first, bytesPerSecond, skip }: Steady, from: number, to: number): { bytes: [number, number]; at: number } {
  const start = first + Math.max(0, Math.floor((from + skip) * bytesPerSecond));
  const end = first + Math.ceil((to + skip) * bytesPerSecond);
  return { bytes: [start, end], at: (start - first) / bytesPerSecond - skip };
}

/** 받은 부분에서 온전한 조각만 남기고, 첫 조각이 전체의 몇 초인지 센다. 셈이 맞지 않는 음원이면 null */
export function trimClip(bytes: Uint8Array<ArrayBuffer>, at: number): { audio: Uint8Array<ArrayBuffer>; offset: number } | null {
  // 조각의 가운데에 우연히 머리처럼 생긴 바이트가 있을 수 있다. 이어서 셋이 맞는 자리부터 쓴다.
  for (let from = 0; from < Math.min(bytes.length, 3000); from += 1) {
    if (bytes[from] !== 0xff || (bytes[from + 1] & 0xe0) !== 0xe0) continue;
    const frames = framesOf(bytes.subarray(from));
    if (!frames) continue;
    const { offsets, sizes } = frames;
    const isWhole = offsets[0] === 0 && offsets.every((offset, index) => index === 0 || offset === offsets[index - 1] + sizes[index - 1]);
    if (!isWhole || offsets.length < 3) continue;
    if (frames.isVariable) return null;
    const last = offsets.length - 1;
    return { audio: bytes.slice(from, from + offsets[last] + sizes[last]), offset: at + from / speedOf(frames) };
  }
  return null;
}
