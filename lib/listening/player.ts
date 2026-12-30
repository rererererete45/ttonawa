// 한 편의 음원을 틀고, 지금 어느 낱말을 말하는지 알려 준다.
import { timesOf, type Line } from "./rules";

export interface Playing {
  /** 지금 말하는 줄과 낱말. 말하지 않으면 -1 */
  line: number;
  word: number;
  playing: boolean;
  /** 따라 말할 차례면 0~1로 지난 시간, 아니면 null */
  turn: number | null;
}
export const SILENT: Playing = { line: -1, word: -1, playing: false, turn: null };

/** 첫소리와 끝소리가 잘리지 않게 조금 넉넉히 튼다. */
const LEAD = 0.1;
const TAIL = 0.18;
/** 따라 말할 시간은 문장 길이의 이만큼 */
const TURN_RATIO = 1.3;
const TURN_LEAST_MS = 1500;

export const rangeOf = (lines: readonly Line[], index: number): [number, number] => {
  const { start, end } = lines[index];
  const next = lines[index + 1]?.start ?? Infinity;
  return [Math.max(0, start - LEAD), Math.min(end + TAIL, Math.max(next, end))];
};

export function wordAt(line: Line, now: number): number {
  const times = timesOf(line);
  let found = -1;
  times.forEach((time, index) => {
    if (time && now >= time[0]) found = index;
  });
  // 말이 끝나고 쉬는 동안에는 끈다.
  return found >= 0 && now > times[found]![1] + 0.25 ? -1 : found;
}

export class Player {
  private readonly audio = new Audio();
  private readonly url: string;
  private state = SILENT;
  private readonly listeners = new Set<() => void>();
  /** 새로 틀거나 멈출 때마다 바뀐다. 앞의 일이 뒤늦게 끼어들지 않게 한다. */
  private turnId = 0;
  /** 잠금 화면이나 이어폰에서 다시 틀 때 이어 갈 자리 */
  private last = { from: 0, to: 0, shadow: false };

  /** offset은 blob의 0초가 줄에 적힌 시각으로 몇 초인가. 음원의 한 부분만 받았을 때 쓴다. */
  constructor(blob: Blob, private readonly lines: readonly Line[], private readonly offset = 0) {
    this.url = URL.createObjectURL(blob);
    this.audio.src = this.url;
    this.audio.preservesPitch = true;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  readonly snapshot = (): Playing => this.state;

  setRate(rate: number): void {
    this.audio.defaultPlaybackRate = rate;
    this.audio.playbackRate = rate;
  }

  /** from부터 to까지 이어서 튼다. shadow면 한 줄마다 멈추고 따라 말할 시간을 준다. 끝까지 틀었으면 참 */
  async play(from: number, to: number, shadow = false): Promise<boolean> {
    this.stop();
    if (!this.lines[from] || !this.lines[to]) return false;
    this.last = { from, to, shadow };
    const id = this.turnId;
    if (!shadow) return this.range(id, from, to);
    for (let index = from; index <= to && id === this.turnId; index += 1) {
      await this.range(id, index, index, true);
      if (id === this.turnId) await this.wait(id, index);
    }
    if (id !== this.turnId) return false;
    this.stop();
    return true;
  }

  /** 멈춘 줄부터 마저 튼다. */
  async resume(): Promise<void> {
    const { from, to, shadow } = this.last;
    await this.play(from, to, shadow);
  }

  stop(): void {
    this.turnId += 1;
    if (this.state.line >= 0) this.last.from = this.state.line;
    this.audio.pause();
    this.set(SILENT);
  }

  close(): void {
    this.stop();
    this.audio.removeAttribute("src");
    URL.revokeObjectURL(this.url);
  }

  private async range(id: number, from: number, to: number, more = false): Promise<boolean> {
    const { audio, lines } = this;
    const begin = rangeOf(lines, from)[0];
    const finish = rangeOf(lines, to)[1];
    audio.currentTime = Math.max(0, begin - this.offset);
    this.set({ line: from, word: -1, playing: true, turn: null });
    try {
      await audio.play();
    } catch {
      // 소리를 막아 둔 브라우저이거나 바로 멈췄다.
      if (id === this.turnId) this.stop();
      return false;
    }
    await new Promise<void>((resolve) => {
      // 화면이 꺼지면 그리기는 멈추지만 timeupdate는 온다. 끝나는 때는 둘 다로 본다.
      const check = () => {
        if (id !== this.turnId) return end();
        const now = audio.currentTime + this.offset;
        if (now >= finish || audio.ended) return end();
        const at = lines.findLastIndex(({ start }, index) => index >= from && index <= to && now >= start - LEAD);
        const line = Math.max(from, at);
        this.set({ line, word: wordAt(lines[line], now), playing: true, turn: null });
      };
      let frame = 0;
      const draw = () => {
        check();
        frame = requestAnimationFrame(draw);
      };
      // 전화가 오거나 이어폰을 빼면 브라우저가 멈춘다. 화면도 멈춘 것으로 바꾼다.
      const onPause = () => {
        if (id === this.turnId && audio.paused && !audio.ended) this.stop();
        check();
      };
      const end = () => {
        cancelAnimationFrame(frame);
        audio.removeEventListener("pause", onPause);
        audio.removeEventListener("timeupdate", check);
        audio.removeEventListener("ended", check);
        resolve();
      };
      audio.addEventListener("pause", onPause);
      audio.addEventListener("timeupdate", check);
      audio.addEventListener("ended", check);
      frame = requestAnimationFrame(draw);
    });
    if (id !== this.turnId) return false;
    audio.pause();
    if (!more) this.stop();
    return true;
  }

  private async wait(id: number, line: number): Promise<void> {
    const [begin, finish] = rangeOf(this.lines, line);
    const ms = Math.max(TURN_LEAST_MS, ((finish - begin) / this.audio.playbackRate) * TURN_RATIO * 1000);
    const since = performance.now();
    while (id === this.turnId && performance.now() - since < ms) {
      this.set({ line, word: -1, playing: true, turn: (performance.now() - since) / ms });
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
  }

  private set(next: Playing): void {
    const { line, word, playing, turn } = this.state;
    if (line === next.line && word === next.word && playing === next.playing && turn === next.turn) return;
    this.state = next;
    for (const listener of this.listeners) listener();
  }
}
