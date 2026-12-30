// 일본어 한자와 낱말을 기기에 두고 서버와 맞춘다. 끊겼을 때는 기기에 둔 것으로 계속한다.
import type { KeptJapanese } from "@/lib/words/device-words";
import type { JapaneseResponse } from "./rules";

export type JapaneseResult =
  | { kind: "ok"; etag: string; body: JapaneseResponse }
  /** 마지막으로 받은 것과 같다. */
  | { kind: "same" }
  | { kind: "signed_out" }
  | { kind: "offline"; message: string }
  | { kind: "error"; message: string };
export type JapaneseProblem = Exclude<JapaneseResult, { kind: "ok" | "same" }>;

export interface JapaneseState {
  /** 기기나 서버에서 아직 받지 못했으면 null */
  data: JapaneseResponse | null;
  loading: boolean;
  /** 이 기기에 저장한 낱말 수. 저장하지 못했으면 failed, 아직 모르면 null */
  kept: number | "failed" | null;
  /** 마지막으로 읽다 난 문제. data가 있으면 예전 것을 계속 쓴다. */
  problem: JapaneseProblem | null;
}
export const NO_JAPANESE: JapaneseState = { data: null, loading: true, kept: null, problem: null };

export interface JapaneseDeps {
  fetch: (etag: string | null) => Promise<JapaneseResult>;
  loadKept: () => Promise<KeptJapanese | null>;
  keep: (japanese: KeptJapanese) => Promise<void>;
}

export class JapaneseStore {
  private state = NO_JAPANESE;
  private etag: string | null = null;
  private readonly listeners = new Set<() => void>();
  private opened: Promise<void> | null = null;
  private reading: Promise<void> | null = null;

  constructor(private readonly deps: JapaneseDeps) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  readonly snapshot = (): JapaneseState => this.state;

  /** 기기에 둔 것을 먼저 쓰고, 바뀐 것이 있는지 서버에 묻는다. 이미 묻고 있으면 그 답을 기다린다. */
  refresh(): Promise<void> {
    this.reading ??= this.read().finally(() => (this.reading = null));
    return this.reading;
  }

  private async read(): Promise<void> {
    await (this.opened ??= this.open());
    this.set({ loading: true });
    const result = await this.deps.fetch(this.etag);
    if (result.kind === "same") return this.set({ loading: false, problem: null });
    if (result.kind !== "ok") return this.set({ loading: false, problem: result });
    this.etag = result.etag;
    this.set({ data: result.body, loading: false, problem: null });
    // 저장하지 못해도 지금 화면에서는 풀 수 있다.
    const saved = await this.deps.keep({ ...result.body, etag: result.etag }).then(() => true, () => false);
    this.set({ kept: saved ? result.body.words.length : "failed" });
  }

  private async open(): Promise<void> {
    const kept = await this.deps.loadKept().catch(() => null);
    if (!kept) return;
    const { etag, ...data } = kept;
    this.etag = etag;
    this.set({ data, kept: data.words.length });
  }

  private set(changes: Partial<JapaneseState>): void {
    this.state = { ...this.state, ...changes };
    for (const listener of this.listeners) listener();
  }
}
