// 설정을 기기에 두고 서버와 맞춘다. 끊겼을 때는 기기에 둔 설정으로 계속한다.
import type { ApiFailure } from "@/lib/logs/client";
import type { SettingsApi } from "./client";
import { DEFAULT_SETTINGS, type SettingChanges, type Settings } from "./rules";

export interface SettingsState {
  settings: Settings;
  /** 기기나 서버에서 한 번이라도 읽었는가. 아니면 기본값이다. */
  known: boolean;
  /** 마지막으로 서버에서 읽거나 쓰다 난 문제 */
  problem: ApiFailure | null;
}

export const EMPTY_SETTINGS: SettingsState = { settings: DEFAULT_SETTINGS, known: false, problem: null };

export interface SettingsDeps {
  api: SettingsApi;
  loadKept: () => Promise<Settings | null>;
  keep: (settings: Settings) => Promise<void>;
}

export class SettingsStore {
  private state = EMPTY_SETTINGS;
  private readonly listeners = new Set<() => void>();
  /** 늦게 온 예전 답이 새 설정을 덮지 않게 순서를 센다. */
  private turn = 0;
  private opened: Promise<void> | null = null;

  constructor(private readonly deps: SettingsDeps) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  readonly snapshot = (): SettingsState => this.state;

  /** 기기에 둔 것을 먼저 쓰고, 서버에서 새로 읽는다. */
  async refresh(): Promise<void> {
    await (this.opened ??= this.open());
    const mine = ++this.turn;
    const result = await this.deps.api.load();
    if (mine !== this.turn) return;
    if (result.kind === "ok") await this.accept(result.body.settings);
    else this.set({ ...this.state, problem: result });
  }

  /** 서버에 저장된 것이 확인됐을 때만 바꾼다. 문제가 있으면 돌려준다. */
  async save(changes: SettingChanges): Promise<ApiFailure | null> {
    const mine = ++this.turn;
    const result = await this.deps.api.save(changes);
    if (result.kind === "ok") {
      if (mine === this.turn) await this.accept(result.body.settings);
      return null;
    }
    if (mine === this.turn) this.set({ ...this.state, problem: result });
    // 저장됐는지 모르면 서버에 있는 것을 다시 읽어 보여 준다.
    if (result.kind === "unknown") void this.refresh();
    return result;
  }

  /** 서버가 스스로 바꾼 설정을 받는다. */
  async receive(settings: Settings): Promise<void> {
    this.turn += 1;
    await this.accept(settings);
  }

  private async open(): Promise<void> {
    const kept = await this.deps.loadKept().catch(() => null);
    if (kept && !this.state.known) this.set({ settings: kept, known: true, problem: null });
  }

  private async accept(settings: Settings): Promise<void> {
    this.set({ settings, known: true, problem: null });
    // 저장하지 못해도 지금 화면에서는 쓸 수 있다.
    await this.deps.keep(settings).catch(() => undefined);
  }

  private set(state: SettingsState): void {
    this.state = state;
    for (const listener of this.listeners) listener();
  }
}
