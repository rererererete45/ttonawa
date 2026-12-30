"use client";

import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore,
  type ReactNode,
} from "react";
import { keepWords, loadKeptWords } from "@/lib/offline/browser";
import { loadWords } from "@/lib/words/client";
import type { KeptWords } from "@/lib/words/device-words";
import { foldWords } from "@/lib/words/places";
import type { Word, WordsResponse } from "@/lib/words/rules";
import { topicsByDay, type Topics } from "@/lib/words/view";

type Problem = { kind: "signed_out" } | { kind: "offline" | "error"; message: string };

/** 앱으로 돌아왔을 때 이만큼 지났으면 바뀐 것이 있는지 다시 확인한다. */
const RECHECK_MS = 15_000;
/** 연결됐다는데 서버에 닿지 않으면 이만큼 뒤에 다시 읽는다. */
const RETRY_MS = 10_000;

export interface WordsState {
  /** 아직 한 번도 받지 못했으면 null. 여러 책에 있는 같은 단어는 하나로 합쳐져 있다. */
  data: WordsResponse | null;
  topics: Topics;
  loading: boolean;
  /** 이 기기에 저장한 단어 수. 저장하지 못했으면 failed, 아직 모르면 null */
  kept: number | "failed" | null;
  /** 인터넷이 끊겼거나 서버에 닿지 않는다. 단어를 추가하거나 고칠 수 없다. */
  offline: boolean;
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

/** 일본어 화면은 이것을 일본어 낱말로 바꿔 끼운다 (app/ja/japanese-context.tsx). */
export const WordsContext = createContext<WordsState | null>(null);

export function useWords(): WordsState {
  const state = useContext(WordsContext);
  if (!state) throw new Error("WordsProvider 안에서만 쓸 수 있다");
  return state;
}

export function watchOnline(changed: () => void) {
  window.addEventListener("online", changed);
  window.addEventListener("offline", changed);
  return () => {
    window.removeEventListener("online", changed);
    window.removeEventListener("offline", changed);
  };
}

export function WordsProvider({ account, children }: { account: string; children: ReactNode }) {
  /** 시트에서 읽은 그대로 */
  const [read, setRead] = useState<KeptWords | null>(null);
  const data = useMemo(() => read && { ...read, words: [...foldWords(read.words)] }, [read]);
  const [kept, setKept] = useState<WordsState["kept"]>(null);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [notice, setNotice] = useState<WordsState["notice"]>(null);
  const online = useSyncExternalStore(watchOnline, () => navigator.onLine, () => true);
  const latest = useRef<KeptWords | null>(null);
  /** 기기에 저장된 것. 화면에 보이는 것과 다르면 다시 저장한다. */
  const saved = useRef<KeptWords | null>(null);
  /** 늦게 온 예전 답이 새 내용을 덮지 않게 순서를 센다. */
  const turn = useRef(0);
  const checkedAt = useRef(0);

  /** 화면에 보이고, 다음에 인터넷 없이도 열리게 기기에 저장한다. */
  const show = useCallback(
    (next: KeptWords) => {
      latest.current = next;
      setRead(next);
      if (saved.current === next) return;
      void keepWords(account, next).then((count) => {
        if (latest.current !== next) return;
        if (count !== null) saved.current = next;
        setKept(count === null ? "failed" : foldWords(next.words).length);
      });
    },
    [account],
  );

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
    if (result.kind !== "ok" && result.kind !== "same") {
      if (current) setProblem(result);
      return { problem: result };
    }
    const next = result.kind === "ok" ? { ...result.body, etag: result.etag } : known!;
    if (current) {
      setProblem(null);
      show(next);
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
    let closed = false;
    // 화면이 열린 뒤에 읽기 시작한다. 기기에 있는 것을 먼저 보이고 바뀌었는지 서버에 묻는다.
    const first = setTimeout(async () => {
      const words = await loadKeptWords(account);
      if (closed) return;
      if (words && !latest.current) {
        saved.current = words;
        show(words);
        setKept(foldWords(words.words).length);
      }
      void refresh();
    }, 0);
    const recheck = () => {
      if (document.visibilityState === "visible" && Date.now() - checkedAt.current > RECHECK_MS) {
        void refresh();
      }
    };
    document.addEventListener("visibilitychange", recheck);
    const reconnected = () => void refresh();
    window.addEventListener("focus", recheck);
    window.addEventListener("online", reconnected);
    return () => {
      closed = true;
      clearTimeout(first);
      document.removeEventListener("visibilitychange", recheck);
      window.removeEventListener("focus", recheck);
      window.removeEventListener("online", reconnected);
    };
  }, [account, refresh, show]);

  // 연결됐다고 나와도 서버에 닿지 않을 때가 있다. 닿을 때까지 다시 읽는다.
  useEffect(() => {
    if (problem?.kind !== "offline" || !online) return;
    const timer = setTimeout(() => {
      if (document.visibilityState === "visible") void refresh();
    }, RETRY_MS);
    return () => clearTimeout(timer);
  }, [problem, online, refresh]);

  // 나중에 같은 단어를 다시 열었을 때 예전 안내가 남아 있지 않게 한다.
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 8000);
    return () => clearTimeout(timer);
  }, [notice]);

  const topics = useMemo(() => topicsByDay(data?.words ?? []), [data]);
  const offline = !online || problem?.kind === "offline";
  const state = useMemo(
    () => ({ data, topics, loading, kept, offline, problem, refresh, put, notice, setNotice }),
    [data, topics, loading, kept, offline, problem, refresh, put, notice],
  );
  return <WordsContext value={state}>{children}</WordsContext>;
}
