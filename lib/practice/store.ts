// 실전 문제를 기기에 두고 서버와 맞춘다. 끊겼을 때는 기기에 둔 문제로 계속한다.
import type { KeptQuestions } from "@/lib/words/device-words";
import type { Question, QuestionsResponse } from "./rules";

export type QuestionsResult =
  | { kind: "ok"; etag: string; body: QuestionsResponse }
  /** 마지막으로 받은 것과 같다. */
  | { kind: "same" }
  | { kind: "signed_out" }
  | { kind: "offline" }
  | { kind: "error"; message: string };
export type QuestionsProblem = Exclude<QuestionsResult, { kind: "ok" | "same" }>;

export interface QuestionsState {
  /** 기기나 서버에서 아직 받지 못했으면 null */
  questions: readonly Question[] | null;
  /** 시트에 questions 탭이 있는가 */
  ready: boolean;
  /** 시트에 있지만 읽지 못해 뺀 행의 수 */
  skipped: number;
  loading: boolean;
  /** 마지막으로 읽다 난 문제. questions가 있으면 예전 문제를 계속 쓴다. */
  problem: QuestionsProblem | null;
}
export const NO_QUESTIONS: QuestionsState = {
  questions: null, ready: false, skipped: 0, loading: true, problem: null,
};

export interface QuestionsDeps {
  fetch: (etag: string | null) => Promise<QuestionsResult>;
  loadKept: () => Promise<KeptQuestions | null>;
  keep: (questions: KeptQuestions) => Promise<void>;
}

export class QuestionStore {
  private state = NO_QUESTIONS;
  private etag: string | null = null;
  private readonly listeners = new Set<() => void>();
  private opened: Promise<void> | null = null;
  private reading: Promise<void> | null = null;

  constructor(private readonly deps: QuestionsDeps) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  readonly snapshot = (): QuestionsState => this.state;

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
    const kept = { ...result.body, etag: result.etag };
    this.show(kept);
    this.set({ loading: false, problem: null });
    // 저장하지 못해도 지금 화면에서는 풀 수 있다.
    await this.deps.keep(kept).catch(() => undefined);
  }

  private async open(): Promise<void> {
    const kept = await this.deps.loadKept().catch(() => null);
    if (kept) this.show(kept);
  }

  private show({ questions, ready, skipped, etag }: KeptQuestions): void {
    this.etag = etag;
    this.set({ questions, ready, skipped: skipped.length });
  }

  private set(changes: Partial<QuestionsState>): void {
    this.state = { ...this.state, ...changes };
    for (const listener of this.listeners) listener();
  }
}
