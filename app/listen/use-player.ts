"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Player, SILENT, type Playing } from "@/lib/listening/player";
import type { Article } from "@/lib/listening/rules";
import type { Task } from "@/lib/listening/tasks";
import type { Listening, Problem, Sound } from "./use-listening";

const nothing = () => () => undefined;
const silent = () => SILENT;

/** 한 편의 음원 전체를 받아 틀 준비를 한다. */
export function usePlayer(article: Article, audioOf: Listening["audioOf"]) {
  const load = useCallback(async () => {
    const audio = await audioOf(article.track);
    return audio instanceof Blob ? { audio, offset: 0 } : audio;
  }, [article, audioOf]);
  return useSound(article, load);
}

/** from줄부터 to줄까지의 소리만 받아 틀 준비를 한다. */
export function useClip({ article, from, to }: Pick<Task, "article" | "from" | "to">, clipOf: Listening["clipOf"]) {
  const load = useCallback(() => clipOf(article, from, to), [article, from, to, clipOf]);
  return useSound(article, load);
}

function useSound(article: Article, load: () => Promise<Sound | Problem>) {
  const [player, setPlayer] = useState<Player | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let opened: Player | null = null;
    let closed = false;
    void load().then((sound) => {
      if (closed) return;
      if (!("audio" in sound)) return setProblem(sound);
      const next = new Player(sound.audio, article.lines, sound.offset);
      opened = next;
      setPlayer(next);
      // 잠금 화면에 무엇을 듣는지 적는다.
      if ("mediaSession" in navigator) {
        navigator.mediaSession.metadata = new MediaMetadata({ title: article.title, artist: article.unit || `CNN News Light ${article.book}` });
        navigator.mediaSession.setActionHandler("pause", () => next.stop());
        navigator.mediaSession.setActionHandler("play", () => void next.resume());
      }
    });
    return () => {
      closed = true;
      opened?.close();
      if (opened && "mediaSession" in navigator) {
        navigator.mediaSession.metadata = null;
        navigator.mediaSession.setActionHandler("pause", null);
        navigator.mediaSession.setActionHandler("play", null);
      }
      setPlayer(null);
    };
  }, [article, load, attempt]);
  const retry = useCallback(() => {
    setProblem(null);
    setAttempt((before) => before + 1);
  }, []);
  return { player, problem, retry };
}

export const usePlaying = (player: Player | null): Playing =>
  useSyncExternalStore(player?.subscribe ?? nothing, player?.snapshot ?? silent, silent);
