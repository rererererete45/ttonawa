"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { exactAudio } from "@/lib/listening/exact";
import { trimClip } from "@/lib/listening/clip";
import { AUDIO_AT, filled, type Article, type ListeningResponse } from "@/lib/listening/rules";
import { listeningDevice } from "@/lib/offline/browser";
import { askPacked, readJson, UNREADABLE } from "@/lib/packed";

const TIMEOUT_MS = 60_000;
/** 새 글을 받는 데 이보다 오래 걸리면 받는 중이라고 알린다. */
const SLOW_MS = 1_500;
/** 글은 거의 바뀌지 않는다. 듣기를 다시 열었을 때 이만큼 지났으면 바뀌었는지 묻는다. */
const RECHECK_MS = 10 * 60_000;

export type Problem = { kind: "signed_out" } | { kind: "offline" } | { kind: "error"; message: string };

/** 틀 준비가 된 소리. offset은 이 소리의 0초가 음원 전체의 몇 초인가 */
export interface Sound {
  audio: Blob;
  offset: number;
}
/** 부분만 받을 때 앞뒤로 더 받는 시간(초). 자른 자리의 첫 조각은 소리가 온전하지 않다. */
const MARGIN = 1;
/** 필요한 부분이 음원의 이만큼을 넘으면 전체를 받는다. */
const WHOLE_FROM = 0.6;
/** 메모리에 두는 부분의 수 */
const CLIPS = 60;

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
  /** 음원의 일부만 있는 것 */
  clips: ReadonlySet<string>;
}
const NOTHING: State = { body: null, problem: null, slow: false, saved: new Set(), clips: new Set() };

const spanOf = ({ lines }: Article, from: number, to: number): [number, number] =>
  [Math.max(0, lines[from].start - MARGIN), lines[to].end + MARGIN];
const clipKey = ({ track }: Article, [start, end]: readonly [number, number]): string => `${track}:${start.toFixed(2)}-${end.toFixed(2)}`;

/** 글이 2MB라 메뉴를 옮길 때마다 기기에서 꺼내지 않는다. 앱이 켜져 있는 동안 하나만 둔다. */
class ListeningStore {
  private state = NOTHING;
  private etag: string | null = null;
  private readAt = 0;
  private opened: Promise<void> | null = null;
  private reading: Promise<void> | null = null;
  private readonly listeners = new Set<() => void>();
  private readonly clips = new Map<string, Promise<Sound | Problem>>();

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
    return this.keepWhole(id, received);
  }

  /**
   * 몇 줄만 트는 데 필요한 부분. 여러 교재를 섞어 풀 때 문제마다 긴 음원을 다 받지 않는다. 먼저 받아 두려고
   * 부른 것과 지금 틀려고 부른 것이 겹치면 한 번만 받는다.
   */
  clipOf(article: Article, from: number, to: number): Promise<Sound | Problem> {
    const [start, end] = spanOf(article, from, to);
    const key = clipKey(article, [start, end]);
    const known = this.clips.get(key);
    if (known) return known;
    const found = this.findClip(article.track, key, start, end);
    // 메모리에는 시험 한 번의 몫만 둔다. 나머지는 기기에 있다.
    if (this.clips.size >= CLIPS) this.clips.delete(this.clips.keys().next().value!);
    this.clips.set(key, found);
    void found.then((sound) => ("audio" in sound ? undefined : this.clips.delete(key)));
    return found;
  }

  private async findClip(track: string, key: string, start: number, end: number): Promise<Sound | Problem> {
    const whole = await listeningDevice.loadAudio(this.account, track).catch(() => null);
    if (whole) return { audio: whole, offset: 0 };
    const kept = await listeningDevice.loadClip(this.account, key).catch(() => null);
    if (kept) return kept;
    const wholeOf = async (): Promise<Sound | Problem> => {
      const audio = await this.audioOf(track);
      return audio instanceof Blob ? { audio, offset: 0 } : audio;
    };
    // 어차피 거의 다 받아야 하면 전체를 받아 둔다. 그 편을 열었을 때도 쓴다.
    const length = Math.max(0, ...(this.state.body?.articles ?? [])
      .filter((each) => each.track === track).map(({ lines }) => lines.at(-1)?.end ?? 0));
    if (end - start > length * WHOLE_FROM) return wholeOf();
    const response = await request(`/api/listening/audio/${track}?from=${start.toFixed(2)}&to=${end.toFixed(2)}`);
    if (!(response instanceof Response)) return response;
    const at = response.headers.get(AUDIO_AT);
    const received = await response.blob().catch(() => null);
    if (!received || received.size !== Number(response.headers.get("x-audio-bytes") ?? received.size)) return { kind: "offline" };
    // 비트레이트가 바뀌는 음원은 전체가 온다.
    if (at === null) return { audio: await this.keepWhole(track, received), offset: 0 };
    const clip = trimClip(new Uint8Array(await received.arrayBuffer()), Number(at));
    if (!clip) return wholeOf();
    const sound = { audio: new Blob([clip.audio], { type: "audio/mpeg" }), offset: clip.offset };
    void listeningDevice.keepClip(this.account, key, sound).then(
      () => this.set({ clips: new Set([...this.state.clips, key]) }),
      () => undefined,
    );
    return sound;
  }

  private async keepWhole(id: string, received: Blob): Promise<Blob> {
    const audio = await exactAudio(received);
    await listeningDevice.keepAudio(this.account, id, audio).then(
      () => this.set({ saved: new Set([...this.state.saved, id]) }),
      () => undefined,
    );
    return audio;
  }

  private async open(): Promise<void> {
    const [kept, { tracks, clips }] = await Promise.all([
      listeningDevice.load(this.account).catch(() => null),
      listeningDevice.keptAudio(this.account).catch(() => ({ tracks: [], clips: [] })),
    ]);
    this.etag = kept?.etag ?? null;
    this.set({ body: kept && filled(kept), saved: new Set([...tracks, ...this.state.saved]), clips: new Set([...clips, ...this.state.clips]) });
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
  /** 한 편에서 from줄부터 to줄까지의 소리 */
  clipOf: (article: Article, from: number, to: number) => Promise<Sound | Problem>;
  /** 인터넷이 없어도 그 줄들을 틀 수 있는가 */
  hasSound: (article: Article, from: number, to: number) => boolean;
}

export function useListening(account: string): Listening {
  // 기기 저장소는 브라우저에만 있다.
  const store = typeof window === "undefined" ? null : storeOf(account);
  const { body, problem, slow, saved, clips } = useSyncExternalStore(store?.subscribe ?? silent, store?.snapshot ?? nothing, nothing);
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
  const clipOf = useCallback<Listening["clipOf"]>((article, from, to) => store!.clipOf(article, from, to), [store]);
  const hasSound = useCallback<Listening["hasSound"]>(
    (article, from, to) => saved.has(article.track) || clips.has(clipKey(article, spanOf(article, from, to))), [saved, clips],
  );
  const refresh = useCallback(() => store?.refresh(), [store]);
  return {
    articles: body?.articles ?? null, ready: body?.ready ?? false, skipped: body?.skipped.length ?? 0,
    problem, slow, refresh, saved, audioOf, clipOf, hasSound,
  };
}
