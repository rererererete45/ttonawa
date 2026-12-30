"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { exactAudio } from "@/lib/listening/exact";
import { filled, type Article, type ListeningResponse } from "@/lib/listening/rules";
import { listeningDevice } from "@/lib/offline/browser";
import { askPacked, readJson, UNREADABLE } from "@/lib/packed";

const TIMEOUT_MS = 60_000;
/** 새 글을 받는 데 이보다 오래 걸리면 받는 중이라고 알린다. */
const SLOW_MS = 1_500;
/** 글은 거의 바뀌지 않는다. 듣기를 다시 열었을 때 이만큼 지났으면 바뀌었는지 묻는다. */
const RECHECK_MS = 10 * 60_000;

export type Problem = { kind: "signed_out" } | { kind: "offline" } | { kind: "error"; message: string };

async function request(path: string, headers: Record<string, string> = {}): Promise<Response | Problem> {
  try {
    const response = await fetch(path, {
      cache: "no-store",
      headers,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.ok || response.status === 304) return response;
    if (response.status === 401) return { kind: "signed_out" };
    const { error } = (await response.json().catch(() => ({}))) as { error?: unknown };
    return { kind: "error", message: typeof error === "string" ? error : "서버에서 문제가 생겼어요." };
  } catch {
    return { kind: "offline" };
  }
}

interface State {
  body: ListeningResponse | null;
  problem: Problem | null;
  /** 새 글을 받느라 오래 걸리고 있는가. 그동안 보이는 것은 기기에 있던 글이다. */
  slow: boolean;
  /** 음원이 기기에 있는 track */
  saved: ReadonlySet<string>;
}
const NOTHING: State = { body: null, problem: null, slow: false, saved: new Set() };

/** 글이 2MB라 메뉴를 옮길 때마다 기기에서 꺼내지 않는다. 앱이 켜져 있는 동안 하나만 둔다. */
class ListeningStore {
  private state = NOTHING;
  private etag: string | null = null;
  private readAt = 0;
  private opened: Promise<void> | null = null;
  private reading: Promise<void> | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(readonly account: string) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  readonly snapshot = (): State => this.state;

  /** 기기에 둔 글을 먼저 보이고, 바뀌었는지 서버에 묻는다. */
  refresh(): void {
    if (this.reading || (!this.state.problem && Date.now() - this.readAt < RECHECK_MS)) return;
    const timer = setTimeout(() => this.set({ slow: true }), SLOW_MS);
    this.reading = this.read().finally(() => {
      clearTimeout(timer);
      this.reading = null;
      if (this.state.slow) this.set({ slow: false });
    });
  }

  /** 기기에 있으면 그것을, 없으면 받아서 기기에 둔다. */
  async audioOf(id: string): Promise<Blob | Problem> {
    const kept = await listeningDevice.loadAudio(this.account, id).catch(() => null);
    if (kept) return kept;
    const response = await request(`/api/listening/audio/${id}`);
    if (!(response instanceof Response)) return response;
    const received = await response.blob().catch(() => null);
    if (!received || received.size !== Number(response.headers.get("x-audio-bytes") ?? received.size)) return { kind: "offline" };
    const audio = await exactAudio(received);
    await listeningDevice.keepAudio(this.account, id, audio).then(
      () => this.set({ saved: new Set([...this.state.saved, id]) }),
      () => undefined,
    );
    return audio;
  }

  private async open(): Promise<void> {
    const [kept, audio] = await Promise.all([
      listeningDevice.load(this.account).catch(() => null),
      listeningDevice.keptAudio(this.account).catch(() => []),
    ]);
    this.etag = kept?.etag ?? null;
    this.set({ body: kept && filled(kept), saved: new Set([...audio, ...this.state.saved]) });
  }

  private async read(): Promise<void> {
    await (this.opened ??= this.open());
    const response = await request("/api/listening", { ...askPacked(), ...(this.etag && { "if-none-match": this.etag }) });
    if (!(response instanceof Response)) return this.set({ problem: response });
    if (response.status !== 304) {
      let body: ListeningResponse | null;
      try {
        body = await readJson<ListeningResponse>(response);
      } catch {
        return this.set({ problem: { kind: "offline" } });
      }
      if (!Array.isArray(body?.articles)) return this.set({ problem: { kind: "error", message: UNREADABLE } });
      this.etag = response.headers.get("etag");
      this.set({ body });
      // 저장하지 못해도 지금 화면에서는 들을 수 있다.
      void listeningDevice.keep(this.account, { ...body, etag: this.etag ?? "" }).catch(() => undefined);
    }
    this.readAt = Date.now();
    this.set({ problem: null });
  }

  private set(changes: Partial<State>): void {
    this.state = { ...this.state, ...changes };
    for (const listener of this.listeners) listener();
  }
}

let opened: ListeningStore | null = null;
const storeOf = (account: string): ListeningStore =>
  opened?.account === account ? opened : (opened = new ListeningStore(account));

const nothing = () => NOTHING;
const silent = () => () => undefined;

export interface Listening {
  /** 기기나 서버에서 아직 받지 못했으면 null */
  articles: readonly Article[] | null;
  ready: boolean;
  skipped: number;
  problem: Problem | null;
  slow: boolean;
  /** 문제가 생겼을 때 다시 받는다. */
  refresh: () => void;
  saved: ReadonlySet<string>;
  /** 한 편의 음원. 편의 track으로 부른다. */
  audioOf: (id: string) => Promise<Blob | Problem>;
}

export function useListening(account: string): Listening {
  // 기기 저장소는 브라우저에만 있다.
  const store = typeof window === "undefined" ? null : storeOf(account);
  const { body, problem, slow, saved } = useSyncExternalStore(store?.subscribe ?? silent, store?.snapshot ?? nothing, nothing);
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") store?.refresh();
    };
    refresh();
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [store]);
  const audioOf = useCallback((id: string) => store!.audioOf(id), [store]);
  const refresh = useCallback(() => store?.refresh(), [store]);
  return {
    articles: body?.articles ?? null, ready: body?.ready ?? false, skipped: body?.skipped.length ?? 0,
    problem, slow, refresh, saved, audioOf,
  };
}
