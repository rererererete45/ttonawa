"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Player, SILENT, type Playing } from "@/lib/listening/player";
import type { Article } from "@/lib/listening/rules";
import type { Listening, Problem } from "./use-listening";

const nothing = () => () => undefined;
const silent = () => SILENT;

/** 음원을 받아 틀 준비를 한다. */
export function usePlayer(article: Article, audioOf: Listening["audioOf"]) {
  const [player, setPlayer] = useState<Player | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let opened: Player | null = null;
    let closed = false;
    void audioOf(article.track).then((audio) => {
      if (closed) return;
      if (!(audio instanceof Blob)) return setProblem(audio);
      const next = new Player(audio, article.lines);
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
  }, [article, audioOf, attempt]);
  const retry = useCallback(() => {
    setProblem(null);
    setAttempt((before) => before + 1);
  }, []);
  return { player, problem, retry };
}

export const usePlaying = (player: Player | null): Playing =>
  useSyncExternalStore(player?.subscribe ?? nothing, player?.snapshot ?? silent, silent);
