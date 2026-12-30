// 음원에서 원하는 시각을 정확히 찾게 한다 (명세서 5.8).
// 비트레이트가 바뀌는 mp3(VBR)는 시각에서 자리를 바로 셈할 수 없어, 크롬이 몇 초까지 어긋난 곳에서 튼다.
// 소리는 그대로 두고, 조각마다의 자리를 적은 mp4 상자에 옮겨 담으면 정확한 곳을 찾는다.

const RATES: Record<number, readonly number[]> = {
  3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000],
};
const KBPS_1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const KBPS_2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];

export interface Frames {
  offsets: number[];
  sizes: number[];
  rate: number;
  /** 한 조각에 든 소리의 수 */
  samples: number;
  channels: number;
  isVariable: boolean;
  /** 첫 소리 조각의 비트레이트 */
  kbps: number;
  /** 앞에서 버리는 소리의 수. 만든 프로그램이 머리 조각에 적어 두면 브라우저가 그만큼 건너뛰고 0초로 센다. */
  skip: number;
}

/** 머리 조각(Xing, Info)에 적힌, 앞에 덧붙은 빈 소리의 길이. 크롬이 쓰는 ffmpeg가 세는 방법과 같다. */
function skipOf(bytes: Uint8Array, tag: number): number {
  const flags = bytes[tag + 7];
  const at = tag + 8 + (flags & 1 ? 4 : 0) + (flags & 2 ? 4 : 0) + (flags & 4 ? 100 : 0) + (flags & 8 ? 4 : 0) + 21;
  return ((bytes[at] ?? 0) << 4 | (bytes[at + 1] ?? 0) >> 4) + 529;
}

/** 앞에 붙은 제목 따위(ID3)의 길이. 없으면 0 */
export const titleLength = (bytes: Uint8Array): number =>
  bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33
    ? 10 + ((bytes[6] << 21) | (bytes[7] << 14) | (bytes[8] << 7) | bytes[9]) : 0;

/** mp3를 조각으로 나눈다. mp3가 아니거나 조각의 모양이 도중에 바뀌면 null */
export function framesOf(bytes: Uint8Array): Frames | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = titleLength(bytes);
  let found: Frames | null = null;
  const speeds = new Set<number>();
  while (at + 4 <= bytes.length) {
    const head = view.getUint32(at);
    const [version, kbpsAt, rateAt] = [(head >>> 19) & 3, (head >>> 12) & 15, (head >>> 10) & 3];
    if (head >>> 21 !== 0x7ff || version === 1 || ((head >>> 17) & 3) !== 1 || kbpsAt === 0 || kbpsAt === 15 || rateAt === 3) {
      at += 1;
      continue;
    }
    const rate = RATES[version][rateAt];
    const kbps = (version === 3 ? KBPS_1 : KBPS_2)[kbpsAt];
    const samples = version === 3 ? 1152 : 576;
    const size = Math.floor(((samples / 8) * kbps * 1000) / rate) + ((head >>> 9) & 1);
    if (at + size > bytes.length) break;
    const channels = ((head >>> 6) & 3) === 3 ? 1 : 2;
    if (!found) {
      found = { offsets: [], sizes: [], rate, samples, channels, isVariable: false, kbps, skip: 0 };
      // 첫 조각에 소리 대신 길이를 적어 두는 일이 많다. 소리가 아니므로 뺀다.
      const tag = version === 3 ? (channels === 1 ? 21 : 36) : channels === 1 ? 13 : 21;
      const name = String.fromCharCode(...bytes.subarray(at + tag, at + tag + 4));
      if (name === "Xing" || name === "Info") {
        found.skip = skipOf(bytes, at + tag);
        // Xing은 비트레이트가 바뀌는 음원에 붙는다. 앞부분만 받았을 때도 알 수 있다.
        if (name === "Xing") found.isVariable = true;
        at += size;
        continue;
      }
    }
    if (found.sizes.length === 0) found.kbps = kbps;
    if (found.rate !== rate || found.samples !== samples) return null;
    found.offsets.push(at);
    found.sizes.push(size);
    speeds.add(kbps);
    at += size;
  }
  if (!found || found.sizes.length === 0) return null;
  return { ...found, isVariable: found.isVariable || speeds.size > 1 };
}

type Part = number[] | Uint8Array;
const u16 = (value: number): number[] => [(value >>> 8) & 255, value & 255];
const u32 = (value: number): number[] => [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
const text = (value: string): number[] => [...value].map((letter) => letter.charCodeAt(0));
const zeros = (count: number): number[] => Array<number>(count).fill(0);

function join(parts: readonly Part[]): Uint8Array<ArrayBuffer> {
  const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}
const box = (name: string, ...parts: Part[]): Uint8Array =>
  join([u32(8 + parts.reduce((sum, part) => sum + part.length, 0)), text(name), ...parts]);
const MATRIX = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].flatMap(u32);

/** mp3의 조각들을 mp4에 담는다. 소리는 바꾸지 않는다. */
export function toMp4(bytes: Uint8Array, { offsets, sizes, rate, samples, channels }: Frames): Uint8Array<ArrayBuffer> {
  const count = sizes.length;
  const length = count * samples;
  const total = sizes.reduce((sum, size) => sum + size, 0);
  const sizeTable = new Uint8Array(4 * count);
  const table = new DataView(sizeTable.buffer);
  sizes.forEach((size, index) => table.setUint32(index * 4, size));
  // 0x6B는 mp4에서 mp3를 뜻하는 번호다.
  const decoder = [0x04, 13, rate >= 32000 ? 0x6b : 0x69, 0x15, 0, 0, 0, ...u32(320_000), ...u32(128_000)];
  const describe = [0x03, 3 + decoder.length + 3, ...u16(1), 0, ...decoder, 0x06, 1, 2];
  const sound = box(
    "mp4a", zeros(6), u16(1), zeros(8), u16(channels), u16(16), zeros(4), u32(rate * 65536), box("esds", zeros(4), describe),
  );
  const build = (start: number) => box(
    "moov",
    box("mvhd", zeros(12), u32(rate), u32(length), u32(0x10000), u16(0x100), zeros(10), MATRIX, zeros(24), u32(2)),
    box(
      "trak",
      box("tkhd", [0, 0, 0, 7], zeros(8), u32(1), zeros(4), u32(length), zeros(12), u16(0x100), zeros(2), MATRIX, zeros(8)),
      box(
        "mdia",
        box("mdhd", zeros(12), u32(rate), u32(length), u16(0x55c4), zeros(2)),
        box("hdlr", zeros(8), text("soun"), zeros(12), [0]),
        box(
          "minf",
          box("smhd", zeros(8)),
          box("dinf", box("dref", zeros(4), u32(1), box("url ", [0, 0, 0, 1]))),
          box(
            "stbl",
            box("stsd", zeros(4), u32(1), sound),
            box("stts", zeros(4), u32(1), u32(count), u32(samples)),
            box("stsc", zeros(4), u32(1), u32(1), u32(count), u32(1)),
            box("stsz", zeros(8), u32(count), sizeTable),
            box("stco", zeros(4), u32(1), u32(start)),
          ),
        ),
      ),
    ),
  );
  const kind = box("ftyp", text("isom"), u32(512), text("isommp41"));
  // 앞의 길이를 알아야 소리가 어디서 시작하는지 적을 수 있다. 숫자의 칸 수는 같아 길이는 변하지 않는다.
  const start = kind.length + build(0).length + 8;
  return join([kind, build(start), u32(8 + total), text("mdat"), ...offsets.map((offset, index) => bytes.subarray(offset, offset + sizes[index]))]);
}

/** 비트레이트가 바뀌는 음원만 옮겨 담는다. 다른 것은 받은 그대로 튼다. */
export async function exactAudio(audio: Blob): Promise<Blob> {
  const bytes = new Uint8Array(await audio.arrayBuffer());
  const frames = framesOf(bytes);
  return frames?.isVariable ? new Blob([toMp4(bytes, frames)], { type: "audio/mp4" }) : audio;
}
