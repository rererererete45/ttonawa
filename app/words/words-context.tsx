"use client";

import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode,
} from "react";
import { loadWords } from "@/lib/words/client";
import type { Word, WordsResponse } from "@/lib/words/rules";
import { topicsByDay, type Topics } from "@/lib/words/view";

type Problem = { kind: "signed_out" } | { kind: "error"; message: string };
type Data = WordsResponse & { etag: string | null };

/** 앱으로 돌아왔을 때 이만큼 지났으면 바뀐 것이 있는지 다시 확인한다. */
const RECHECK_MS = 15_000;

interface WordsState {
  /** 아직 한 번도 받지 못했으면 null */
  data: WordsResponse | null;
  topics: Topics;
  loading: boolean;
  /** 마지막으로 읽다 난 문제. data가 있으면 예전 단어는 계속 보여 준다. */
  problem: Problem | null;
  /** 새로 읽는다. 성공하면 최신 단어를, 아니면 문제를 돌려준다. */
  refresh: () => Promise<{ words: readonly Word[] } | { problem: Problem }>;
  /** 저장한 단어를 목록에 바로 반영한다. */
  put: (word: Word) => void;
  /** 방금 저장한 단어에 붙일 안내 */
  notice: { id: string; text: string } | null;
  setNotice: (notice: { id: string; text: string } | null) => void;
}

const WordsContext = createContext<WordsState | null>(null);

export function useWords(): WordsState {
  const state = useContext(WordsContext);
  if (!state) throw new Error("WordsProvider 안에서만 쓸 수 있다");
  return state;
}

export function WordsProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [notice, setNotice] = useState<WordsState["notice"]>(null);
  const latest = useRef<Data | null>(null);
  /** 늦게 온 예전 답이 새 내용을 덮지 않게 순서를 센다. */
  const turn = useRef(0);
  const checkedAt = useRef(0);

  const show = useCallback((next: Data) => {
    latest.current = next;
    setData(next);
  }, []);

  const refresh = useCallback<WordsState["refresh"]>(async () => {
    const mine = ++turn.current;
    setLoading(true);
    const known = latest.current;
    const result = await loadWords(known?.etag ?? null);
    const current = mine === turn.current;
    if (current) {
      checkedAt.current = Date.now();
      setLoading(false);
    }
    if (result.kind === "signed_out" || result.kind === "error") {
      if (current) setProblem(result);
      return { problem: result };
    }
    const next = result.kind === "ok" ? { ...result.body, etag: result.etag } : known!;
    if (current) {
      setProblem(null);
      if (next !== known) show(next);
    }
    return { words: next.words };
  }, [show]);

  const put = useCallback(
    (word: Word) => {
      const known = latest.current;
      if (!known) return;
      // 저장하기 전에 보낸 읽기는 이 단어를 모르므로 버린다.
      turn.current += 1;
      setLoading(false);
      const others = known.words.filter(({ word_id }) => word_id !== word.word_id);
      const after = others.findIndex(
        (each) =>
          each.book > word.book ||
          (each.book === word.book &&
            (each.day > word.day || (each.day === word.day && each.no > word.no))),
      );
      others.splice(after === -1 ? others.length : after, 0, word);
      // 서버의 내용과 비교한 것이 아니므로 다음에는 새로 받는다.
      show({ ...known, words: others, etag: null });
    },
    [show],
  );

  useEffect(() => {
    // 화면이 열린 뒤에 읽기 시작한다.
    const first = setTimeout(refresh, 0);
    const recheck = () => {
      if (document.visibilityState === "visible" && Date.now() - checkedAt.current > RECHECK_MS) {
        void refresh();
      }
    };
    document.addEventListener("visibilitychange", recheck);
    window.addEventListener("focus", recheck);
    return () => {
      clearTimeout(first);
      document.removeEventListener("visibilitychange", recheck);
      window.removeEventListener("focus", recheck);
    };
  }, [refresh]);

  // 나중에 같은 단어를 다시 열었을 때 예전 안내가 남아 있지 않게 한다.
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 8000);
    return () => clearTimeout(timer);
  }, [notice]);

  const topics = useMemo(() => topicsByDay(data?.words ?? []), [data]);
  const state = useMemo(
    () => ({ data, topics, loading, problem, refresh, put, notice, setNotice }),
    [data, topics, loading, problem, refresh, put, notice],
  );
  return <WordsContext value={state}>{children}</WordsContext>;
}
