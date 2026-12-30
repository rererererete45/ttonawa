// 기록이 바뀌면 학습 상태를 다시 계산하고, 시험이 끝나면 그 사본을 states 탭에 쓴다 (명세서 9장 4번, 5번).
// 브라우저의 기능은 밖에서 받아서 테스트에서 그대로 돌릴 수 있게 한다.
import type { ApiResult } from "@/lib/logs/client";
import type { Records } from "@/lib/logs/recorder";
import type { LogEntry } from "@/lib/logs/rules";
import { NO_HISTORY, updateHistory, type History } from "./history";
import type { Weights } from "./schedule";
import { toStateRows, type StateRow } from "./states";

/** 이만큼 계산하면 화면에 차례를 넘긴다. */
const SLICE_MS = 8;

export type CopyState =
  | { kind: "idle" | "waiting" | "writing" }
  | { kind: "failed"; message: string };

export interface StudyState {
  history: History;
  /** 알고 있는 기록을 모두 계산했는가 */
  current: boolean;
  /** states 탭의 사본. waiting이면 아직 쓰지 않은 변화가 있다. */
  copy: CopyState;
}
export const EMPTY_STUDY: StudyState = { history: NO_HISTORY, current: false, copy: { kind: "idle" } };

export interface StudyDeps {
  recorder: {
    subscribe: (listener: () => void) => () => void;
    snapshot: () => Records;
    sync: () => Promise<void>;
    reread: () => Promise<boolean>;
  };
  put: (rows: readonly StateRow[]) => Promise<ApiResult<{ saved: number }>>;
  /** 사본을 써야 한다는 표시. 앱을 껐다 켜도 남아야 한다. 값이 달라졌으면 그사이 또 바뀐 것이다. */
  mark: { read: () => string | null; write: (value: string | null) => void };
  now: () => number;
  /** 화면이 그려질 틈을 준다. */
  pause: () => Promise<void>;
}

const REASONS = {
  signed_out: "로그인이 만료됐어요.",
  other_account: "다른 계정으로 로그인돼 있어요.",
} as const;

export class Study {
  private state = EMPTY_STUDY;
  private readonly listeners = new Set<() => void>();
  private computed: readonly LogEntry[] | null = null;
  /** 기억의 모양. 설정을 읽기 전에는 모르므로 계산을 미룬다. */
  private weights: Weights | null = null;
  private computing: Promise<void> | null = null;
  /** 풀고 있는 시험의 수. 시험이 끝난 뒤에만 사본을 쓴다. */
  private solving = 0;
  private writing: Promise<void> | null = null;
  /** 기록을 한 번 맞출 때마다 한 번만 써 본다. 실패하면 다음에 맞출 때 다시 쓴다. */
  private wasIdle = false;
  private mayWrite = false;

  constructor(private readonly deps: StudyDeps) {
    if (deps.mark.read() !== null) this.set({ copy: { kind: "waiting" } });
    deps.recorder.subscribe(() => this.changed());
    this.changed();
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  readonly snapshot = (): StudyState => this.state;

  /** 기억의 모양을 정한다. 바뀌었으면 모든 단어를 다시 계산한다. */
  use(weights: Weights): void {
    if (this.weights === weights || this.weights?.join() === weights.join()) return;
    const isFirst = this.weights === null;
    this.weights = weights;
    if (!isFirst) {
      this.computed = null;
      this.touch();
    }
    this.changed();
  }

  /** 답을 남길 때마다 부른다. 사본을 다시 써야 한다고 적어 둔다. */
  touch(): void {
    this.deps.mark.write(crypto.randomUUID());
    this.mayWrite = true;
    if (this.state.copy.kind !== "waiting") this.set({ copy: { kind: "waiting" } });
  }

  /** 시험을 시작한다. 끝나면 돌려준 함수를 부른다. */
  begin(): () => void {
    this.solving += 1;
    let open = true;
    return () => {
      if (!open) return;
      open = false;
      this.solving -= 1;
      void this.copy();
    };
  }

  /** 문제를 풀고 있는가 */
  isSolving(): boolean {
    return this.solving > 0;
  }

  /** 시트의 기록을 처음부터 다시 읽어 계산하고 사본을 다시 쓴다. */
  async rebuild(): Promise<"done" | "not_read" | "not_copied"> {
    if (!(await this.deps.recorder.reread())) return "not_read";
    await this.settled();
    // 계산해 둔 것을 버리고 모든 단어를 처음부터 계산한다.
    this.computed = null;
    this.touch();
    this.changed();
    await this.settled();
    return this.state.copy.kind === "idle" ? "done" : "not_copied";
  }

  /** 하고 있던 계산과 쓰기가 끝날 때까지 기다린다. */
  async settled(): Promise<void> {
    for (;;) {
      const work = this.computing ?? this.writing;
      if (!work) return;
      await work;
    }
  }

  private changed(): void {
    const { ready, sync, entries } = this.deps.recorder.snapshot();
    const idle = sync.kind === "idle";
    if (idle && !this.wasIdle) this.mayWrite = true;
    this.wasIdle = idle;
    if (!ready || !this.weights) return;
    if (entries !== this.computed) {
      if (this.state.current) this.set({ current: false });
      this.computing ??= this.compute();
    } else void this.copy();
  }

  /** 계산하는 동안 기록이 또 바뀌면 바뀐 것까지 이어서 계산한다. */
  private async compute(): Promise<void> {
    // 쉬지 않고 끝나도 computing에 담긴 뒤에 비우게 한다.
    await Promise.resolve();
    for (;;) {
      const { entries } = this.deps.recorder.snapshot();
      if (entries === this.computed) break;
      const weights = this.weights!;
      const steps = updateHistory(this.computed ? this.state.history : NO_HISTORY, entries, weights);
      let until = this.deps.now() + SLICE_MS;
      let step = steps.next();
      while (!step.done) {
        if (this.deps.now() >= until) {
          await this.deps.pause();
          until = this.deps.now() + SLICE_MS;
        }
        step = steps.next();
      }
      // 계산하는 사이에 기억의 모양이 바뀌었으면 처음부터 다시 한다.
      if (weights !== this.weights) continue;
      this.computed = entries;
      this.set({ history: step.value, current: entries === this.deps.recorder.snapshot().entries });
    }
    this.computing = null;
    void this.copy();
  }

  /** 못 올린 기록이 없고 시트의 기록을 끝까지 읽어 계산했는가 */
  private canCopy(): boolean {
    const { ready, hasRead, pending, sync, entries } = this.deps.recorder.snapshot();
    return (
      this.solving === 0 && ready && hasRead && pending === 0 && sync.kind === "idle" && entries === this.computed
    );
  }

  private async copy(): Promise<void> {
    if (!this.mayWrite || this.writing || this.computing || !this.canCopy()) return;
    if (this.deps.mark.read() === null) return;
    this.writing = this.write();
    await this.writing;
    this.writing = null;
    // 쓰는 동안 또 바뀌었으면 이어서 쓴다.
    void this.copy();
  }

  private async write(): Promise<void> {
    const { recorder, mark, put } = this.deps;
    if (!recorder.snapshot().complete) {
      // 올리는 사이에 다른 기기가 올린 것까지 읽고 쓴다.
      await recorder.sync();
      while (this.computing) await this.computing;
      if (!this.canCopy()) return;
    }
    const wanted = mark.read();
    this.mayWrite = false;
    this.set({ copy: { kind: "writing" } });
    const result = await put(toStateRows(this.state.history));
    if (result.kind !== "ok") {
      const message = "message" in result ? result.message : REASONS[result.kind];
      return this.set({ copy: { kind: "failed", message } });
    }
    if (mark.read() === wanted) mark.write(null);
    this.set({ copy: { kind: mark.read() === null ? "idle" : "waiting" } });
  }

  private set(changes: Partial<StudyState>): void {
    this.state = { ...this.state, ...changes };
    for (const listener of this.listeners) listener();
  }
}
