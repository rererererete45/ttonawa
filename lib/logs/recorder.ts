// 답을 기기에 저장하고 묶어서 시트로 올린다 (명세서 9장 동기화 규칙).
// 브라우저의 기능은 밖에서 받아서, 끊김과 유실을 테스트에서 똑같이 일으킬 수 있게 한다.
import { REQUEST_TIMEOUT_MS, type ApiFailure, type Cursor, type LogsApi } from "./client";
import type { DeviceDb, KnownLog, Pulled, Sending } from "./device-db";
import { MAX_ENTRIES, MAX_PUSH_BYTES, type LogEntry } from "./rules";

/** 이만큼 풀 때마다 올린다. */
export const SYNC_EVERY = 20;
/** 서버가 요청 하나를 붙들 수 있는 시간 30초(lib/store/sheets/retry.ts)에 여유를 더한 것 */
const SETTLE_MS = 35_000;
const HOLD_MS = REQUEST_TIMEOUT_MS + SETTLE_MS;
const CHECK_MS = 5_000;
const RETRY_MS = 3_000;
const MAX_RETRY_MS = 5 * 60_000;

export type SyncState =
  | { kind: "idle" | "reading" | "sending" | "offline" | "signed_out" | "other_account" }
  /** 보낸 묶음이 시트에 들어갔는지 확인하는 중이다. */
  | { kind: "checking" }
  | { kind: "failed"; message: string };

export interface Records {
  /** 기기에 있던 기록을 읽었는가 */
  ready: boolean;
  /** 시트의 기록을 한 번이라도 읽었는가 */
  hasRead: boolean;
  /** 앱을 연 뒤 시트의 기록을 확인해 보았는가. 끊겨서 읽지 못했어도 참이다. */
  checked: boolean;
  /** 못 올린 기록이 없고, 알고 있는 기록을 모두 시트에서 읽었다. */
  complete: boolean;
  /** 알고 있는 모든 기록. 못 올린 것도 들어 있고 log_id는 겹치지 않는다. */
  entries: readonly LogEntry[];
  /** 못 올린 기록의 수. 아래 unwritten과 rejected도 들어 있다. */
  pending: number;
  /** 기기에도 저장하지 못해 창을 닫으면 사라지는 기록의 수 */
  unwritten: number;
  /** 서버가 값이 잘못됐다고 받지 않은 기록의 수 */
  rejected: number;
  /** 다른 계정으로 푼 기록의 수. 이 계정으로는 올리지 않는다. */
  others: number;
  /** 마지막으로 기기 저장소를 쓰는 데 실패했다. */
  storageBroken: boolean;
  sync: SyncState;
}

export const EMPTY_RECORDS: Records = {
  ready: false, hasRead: false, checked: false, complete: false, entries: [], pending: 0, unwritten: 0, rejected: 0, others: 0,
  storageBroken: false, sync: { kind: "idle" },
};

export interface RecorderDeps {
  account: string;
  db: DeviceDb;
  api: LogsApi;
  /** 탭이 여러 개여도 한 번에 하나만 실행한다. */
  lock: (run: () => Promise<void>) => Promise<void>;
  /** 다른 탭에 기기의 기록이 바뀌었다고 알린다. */
  announce: () => void;
  now: () => number;
  online: () => boolean;
  /** 나중에 실행한다. 돌려준 함수를 부르면 취소한다. */
  later: (run: () => void, ms: number) => () => void;
}

export class Recorder {
  private outbox = new Map<string, LogEntry>();
  /** 기기에 아직 저장하지 못한 것 */
  private readonly unwritten = new Map<string, LogEntry>();
  private known = new Map<string, KnownLog>();
  /** 앱을 다시 열면 한 번 더 보내 본다. */
  private readonly rejected = new Set<string>();
  private cursor: Cursor | null = null;
  private sending: Sending | null = null;
  /** 기기에 적지 못해 여기에만 있는 표시 */
  private unstoredSending: Sending | null = null;
  private others = 0;
  private ready = false;
  private storageBroken = false;
  private state: SyncState = { kind: "idle" };

  private records = EMPTY_RECORDS;
  private readonly listeners = new Set<() => void>();
  /** 기기 저장소를 쓰는 일은 차례로 한다. */
  private turn: Promise<void> = Promise.resolve();
  private running: Promise<void> | null = null;
  private again = false;
  private checked = false;
  /** 다음에 읽을 때 시트를 처음부터 다시 읽는다. */
  private fromStart = false;
  private sinceSync = 0;
  private failures = 0;
  private cancelRetry: (() => void) | null = null;

  constructor(private readonly deps: RecorderDeps) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  readonly snapshot = (): Records => this.records;

  /** 답 하나를 남긴다. 화면은 기다리지 않는다. */
  record(entry: LogEntry): void {
    this.unwritten.set(entry.log_id, entry);
    this.emit(true);
    void this.flush();
    this.sinceSync += 1;
    if (this.sinceSync >= SYNC_EVERY) void this.sync();
  }

  /** 다른 탭이 바꾼 것까지 기기에서 다시 읽는다. */
  refresh(): Promise<void> {
    return this.inTurn(async () => {
      await this.store(async () => {
        const { account, db } = this.deps;
        const loaded = await db.load(account);
        this.outbox = new Map(loaded.outbox.map((entry) => [entry.log_id, entry]));
        this.known = new Map(loaded.known.map((each) => [each.entry.log_id, each]));
        this.cursor = loaded.cursor;
        this.others = loaded.others;
        this.sending = loaded.sending ?? this.unstoredSending;
      });
      this.ready = true;
      this.emit(true);
    });
  }

  /** 시트에서 새 기록을 읽고 못 올린 것을 올린다. 이미 하고 있으면 끝난 뒤 한 번 더 한다. */
  sync(): Promise<void> {
    this.sinceSync = 0;
    this.again = true;
    this.running ??= this.syncUntilDone();
    return this.running;
  }

  /**
   * 시트의 기록을 처음부터 다시 읽는다. 끝까지 읽은 뒤에만 읽어 둔 것을 바꾸고, 못 올린 기록은 건드리지 않는다.
   * 다 읽고 다 올렸으면 참
   */
  async reread(): Promise<boolean> {
    this.fromStart = true;
    await this.sync();
    const done = !this.fromStart && this.state.kind === "idle";
    this.fromStart = false;
    return done;
  }

  private async syncUntilDone(): Promise<void> {
    try {
      while (this.again) {
        this.again = false;
        this.cancelRetry?.();
        this.cancelRetry = null;
        await this.deps.lock(() => this.syncOnce());
        this.checked = true;
        this.emit(false);
      }
    } finally {
      // 위의 확인과 같은 순간에 비워야 그사이 부른 sync()가 묻히지 않는다.
      this.running = null;
    }
  }

  /** 로그아웃할 때 시트에서 읽어 둔 기록을 지운다. 못 올린 기록은 남긴다. */
  forget(): Promise<void> {
    return this.inTurn(async () => {
      this.known.clear();
      this.cursor = null;
      await this.store(() => this.deps.db.forget());
      this.emit(true);
    });
  }

  private async syncOnce(): Promise<void> {
    await this.flush();
    await this.refresh();
    if (!this.deps.online()) return this.setState({ kind: "offline" });
    this.setState({ kind: this.waiting().length > 0 ? "sending" : "reading" });

    // 올리기 전에 읽는다. 결과를 모르던 묶음이 이미 시트에 있으면 여기서 확인된다.
    const failure = await this.pull();
    if (failure) return this.fail(failure);

    // 올리는 동안 새로 푼 답은 다음 묶음으로 미룬다.
    const mine = new Set(this.waiting().map(({ log_id }) => log_id));
    for (;;) {
      const waiting = this.waiting().filter(({ log_id }) => mine.has(log_id));
      if (this.sending) {
        const left = this.sending.until - this.deps.now();
        const unsure = waiting.some(({ log_id }) => this.sending!.ids.includes(log_id));
        // 아직 서버가 처리하고 있을 수 있다. 지금 다시 보내면 두 번 들어간다.
        if (unsure && left > 0 && left <= HOLD_MS) return this.check(left);
        await this.setSending(null);
      }
      const batch = takeBatch(this.deps.account, waiting);
      if (batch.length === 0) break;

      this.setState({ kind: "sending" });
      const ids = batch.map(({ log_id }) => log_id);
      // 보내기 전에 적어 두면, 보내다가 앱이 꺼져도 다음에 확인부터 한다.
      await this.setSending({ ids, until: this.deps.now() + HOLD_MS });
      const result = await this.deps.api.push(this.deps.account, batch);
      if (result.kind === "unknown") {
        const until = Math.min(this.sending!.until, this.deps.now() + SETTLE_MS);
        await this.setSending({ ids, until });
        return this.check(until - this.deps.now());
      }
      if (result.kind === "ok") {
        const saved = new Set(result.body.saved);
        await this.settle(batch.filter(({ log_id }) => saved.has(log_id)));
        for (const id of result.body.rejected) this.rejected.add(id);
        // 서버가 확인해 주지 않은 것은 못 올린 것으로 남긴다.
        if (ids.some((id) => !saved.has(id) && !this.rejected.has(id))) {
          await this.setSending(null);
          return this.fail({ kind: "failed", message: "서버가 일부 기록을 확인해 주지 않았어요." });
        }
        this.failures = 0;
      }
      await this.setSending(null);
      if (result.kind !== "ok") return this.fail(result);
    }
    this.failures = 0;
    this.setState({ kind: "idle" });
  }

  /** 마지막으로 읽은 행 다음부터 끝까지 읽는다. */
  private async pull(): Promise<ApiFailure | null> {
    const { fromStart } = this;
    let clear = fromStart;
    let cursor = clear ? null : this.cursor;
    let entries: LogEntry[] = [];
    for (let more = true; more; ) {
      const result = await this.deps.api.pull(this.deps.account, cursor);
      if (result.kind !== "ok") return result;
      const page = result.body;
      // 이미 읽은 기록이 새 행에서 또 나오면 행이 옮겨진 것이다. 놓친 행이 없게 처음부터 읽는다.
      const moved = !clear && !page.reset && page.entries.some(({ log_id }) => this.known.get(log_id)?.seen);
      if (page.reset || moved) {
        clear = true;
        entries = [];
      }
      if (moved) {
        cursor = null;
        continue;
      }
      entries.push(...page.entries);
      cursor = { row: page.row, last: page.last };
      more = page.more;
    }
    const pulled: Pulled = { clear, entries, cursor: cursor! };
    // 읽는 도중에 부탁받은 것은 다음 차례에 한다.
    if (fromStart) this.fromStart = false;
    const same = this.cursor?.row === cursor!.row && this.cursor.last === cursor!.last;
    if (same && !clear && entries.length === 0) return null;
    await this.inTurn(async () => {
      if (clear) this.known.clear();
      for (const entry of entries) this.known.set(entry.log_id, { entry, seen: true });
      this.drop(entries);
      this.cursor = cursor;
      await this.store(() => this.deps.db.applyPull(pulled));
      this.emit(true);
    });
    this.deps.announce();
    return null;
  }

  private async settle(entries: LogEntry[]): Promise<void> {
    await this.inTurn(async () => {
      for (const entry of entries) this.known.set(entry.log_id, { entry, seen: false });
      this.drop(entries);
      await this.store(() => this.deps.db.settle(entries));
      this.emit(true);
    });
    this.deps.announce();
  }

  private setSending(sending: Sending | null): Promise<void> {
    return this.inTurn(async () => {
      this.sending = sending;
      const stored = await this.store(() => this.deps.db.setSending(this.deps.account, sending));
      this.unstoredSending = stored ? null : sending;
    });
  }

  /** 기기에 저장하지 못한 답을 저장한다. */
  private flush(): Promise<void> {
    return this.inTurn(async () => {
      const entries = [...this.unwritten.values()];
      if (entries.length === 0) return;
      if (await this.store(() => this.deps.db.add(this.deps.account, entries))) {
        for (const entry of entries) {
          this.unwritten.delete(entry.log_id);
          this.outbox.set(entry.log_id, entry);
        }
        this.storageBroken = false;
        this.deps.announce();
      }
      this.emit(false);
    });
  }

  private drop(entries: readonly LogEntry[]): void {
    for (const { log_id } of entries) {
      this.outbox.delete(log_id);
      this.unwritten.delete(log_id);
    }
  }

  /** 못 올린 기록. 푼 순서대로 */
  private waiting(): LogEntry[] {
    return [...new Map([...this.outbox, ...this.unwritten]).values()]
      .filter(({ log_id }) => !this.rejected.has(log_id))
      .sort((a, b) => (a.answered_at < b.answered_at ? -1 : a.answered_at > b.answered_at ? 1 : 0));
  }

  private inTurn(run: () => Promise<void>): Promise<void> {
    const result = this.turn.then(run);
    this.turn = result.catch(() => undefined);
    return result;
  }

  /** 저장소가 고장 나도 메모리에 있는 것으로 계속한다. 고장은 화면에 알린다. */
  private async store(run: () => Promise<void>): Promise<boolean> {
    try {
      await run();
      // 저장하지 못한 답이 남아 있으면 아직 고쳐진 것이 아니다.
      if (this.unwritten.size === 0) this.storageBroken = false;
      return true;
    } catch {
      this.storageBroken = true;
      return false;
    }
  }

  private fail(failure: ApiFailure): void {
    if (failure.kind === "signed_out" || failure.kind === "other_account") {
      // 다시 로그인하고 돌아오면 그때 올린다.
      return this.setState({ kind: failure.kind });
    }
    this.setState({ kind: "failed", message: failure.message });
    // 실패할수록 간격을 늘린다 (명세서 9장 6번).
    this.syncAfter(Math.min(RETRY_MS * 2 ** this.failures, MAX_RETRY_MS));
    this.failures = Math.min(this.failures + 1, 10);
  }

  /** 확인을 기다리는 것은 실패가 아니므로 간격을 늘리지 않는다. */
  private check(left: number): void {
    this.setState({ kind: "checking" });
    this.syncAfter(Math.min(CHECK_MS, left));
  }

  private syncAfter(ms: number): void {
    this.cancelRetry?.();
    this.cancelRetry = this.deps.later(() => void this.sync(), ms);
  }

  private setState(state: SyncState): void {
    this.state = state;
    this.emit(false);
  }

  /** changed는 기록이 늘거나 줄었는가. 아니면 앞의 배열을 그대로 준다. */
  private emit(changed: boolean): void {
    const { outbox, unwritten, known, rejected } = this;
    const pending = new Map([...outbox, ...unwritten]);
    this.records = {
      ready: this.ready,
      hasRead: this.cursor !== null,
      checked: this.checked,
      complete:
        this.cursor !== null && pending.size === 0 && [...known.values()].every(({ seen }) => seen),
      entries: changed
        ? [
            ...[...known.values()].map(({ entry }) => entry).filter(({ log_id }) => !pending.has(log_id)),
            ...pending.values(),
          ]
        : this.records.entries,
      pending: pending.size,
      unwritten: unwritten.size,
      rejected: [...rejected].filter((id) => pending.has(id)).length,
      others: this.others,
      storageBroken: this.storageBroken,
      sync: this.state,
    };
    for (const listener of this.listeners) listener();
  }
}

/** 서버의 한도 안에서 앞에서부터 담는다. */
function takeBatch(account: string, entries: readonly LogEntry[]): LogEntry[] {
  const encoder = new TextEncoder();
  const bytes = (value: unknown) => encoder.encode(JSON.stringify(value)).byteLength;
  let size = bytes({ account, entries: [] });
  const batch: LogEntry[] = [];
  for (const entry of entries.slice(0, MAX_ENTRIES)) {
    size += bytes(entry) + 1;
    if (size > MAX_PUSH_BYTES) break;
    batch.push(entry);
  }
  return batch;
}
