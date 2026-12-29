"use client";

import { useCallback, useEffect, useState } from "react";
import { filled, type Article, type ListeningResponse } from "@/lib/listening/rules";
import { listeningDevice } from "@/lib/offline/browser";

const TIMEOUT_MS = 60_000;

export type Problem = { kind: "signed_out" } | { kind: "offline" } | { kind: "error"; message: string };

async function request(path: string, etag: string | null = null): Promise<Response | Problem> {
  try {
    const response = await fetch(path, {
      cache: "no-store",
      ...(etag && { headers: { "if-none-match": etag } }),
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

export interface Listening {
  /** 기기나 서버에서 아직 받지 못했으면 null */
  articles: readonly Article[] | null;
  ready: boolean;
  skipped: number;
  problem: Problem | null;
  /** 음원이 기기에 있는 track */
  saved: ReadonlySet<string>;
  /** 한 편의 음원. 편의 track으로 부른다. 기기에 있으면 그것을, 없으면 받아서 기기에 둔다. */
  audioOf: (id: string) => Promise<Blob | Problem>;
}

/** 기기에 둔 글을 먼저 보이고, 바뀌었는지 서버에 묻는다. */
export function useListening(account: string): Listening {
  const [body, setBody] = useState<ListeningResponse | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [saved, setSaved] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    let closed = false;
    const timer = setTimeout(async () => {
      const [kept, audio] = await Promise.all([
        listeningDevice.load(account).catch(() => null),
        listeningDevice.keptAudio(account).catch(() => []),
      ]);
      if (closed) return;
      setSaved(new Set(audio));
      if (kept) setBody(filled(kept));
      const response = await request("/api/listening", kept?.etag);
      if (closed) return;
      if (!(response instanceof Response)) return setProblem(response);
      if (response.status === 304) return;
      const next = (await response.json().catch(() => null)) as ListeningResponse | null;
      if (closed || !next) return;
      setBody(next);
      // 저장하지 못해도 지금 화면에서는 들을 수 있다.
      await listeningDevice.keep(account, { ...next, etag: response.headers.get("etag") ?? "" }).catch(() => undefined);
    }, 0);
    return () => {
      closed = true;
      clearTimeout(timer);
    };
  }, [account]);

  const audioOf = useCallback(
    async (id: string) => {
      const kept = await listeningDevice.loadAudio(account, id).catch(() => null);
      if (kept) return kept;
      const response = await request(`/api/listening/audio/${id}`);
      if (!(response instanceof Response)) return response;
      const audio = await response.blob().catch(() => null);
      if (!audio || audio.size !== Number(response.headers.get("x-audio-bytes") ?? audio.size)) return { kind: "offline" } as const;
      await listeningDevice.keepAudio(account, id, audio).then(
        () => setSaved((before) => new Set([...before, id])),
        () => undefined,
      );
      return audio;
    },
    [account],
  );

  return {
    articles: body?.articles ?? null, ready: body?.ready ?? false, skipped: body?.skipped.length ?? 0,
    problem, saved, audioOf,
  };
}
