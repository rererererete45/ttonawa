"use client";

import {
  createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode,
} from "react";
import { LanguageProvider } from "@/app/language";
import { watchOnline, WordsContext, type WordsState } from "@/app/words/words-context";
import { openJapanese } from "@/lib/japanese/browser";
import { createJapaneseCourse } from "@/lib/japanese/course";
import type { Kanji, SkippedLine } from "@/lib/japanese/rules";
import { NO_JAPANESE, type JapaneseStore } from "@/lib/japanese/store";
import { topicsByDay } from "@/lib/words/view";

interface JapaneseData {
  kanji: readonly Kanji[];
  byKanji: ReadonlyMap<string, Kanji>;
  /** 시트에 일본어 탭이 있는가. 아직 모르면 null */
  ready: boolean | null;
  skipped: readonly SkippedLine[];
}
const JapaneseContext = createContext<JapaneseData>({ kanji: [], byKanji: new Map(), ready: null, skipped: [] });
export const useJapanese = (): JapaneseData => useContext(JapaneseContext);

const nothing = () => () => undefined;
const none = () => NO_JAPANESE;

/** 일본어 화면의 틀. 영어 화면이 쓰는 것과 같은 자리에 일본어 낱말을 넣어, 시험과 기록 화면을 함께 쓴다. */
export function JapaneseProvider({ account, children }: { account: string; children: ReactNode }) {
  const [store, setStore] = useState<JapaneseStore | null>(null);
  useEffect(() => {
    // 기기 저장소는 화면이 열린 뒤에만 쓸 수 있다.
    const timer = setTimeout(() => setStore(openJapanese(account)), 0);
    return () => clearTimeout(timer);
  }, [account]);
  const { data, loading, kept, problem } = useSyncExternalStore(store?.subscribe ?? nothing, store?.snapshot ?? none, none);
  const online = useSyncExternalStore(watchOnline, () => navigator.onLine, () => true);

  const refresh = useCallback<WordsState["refresh"]>(async () => {
    await store?.refresh();
    const now = store?.snapshot() ?? NO_JAPANESE;
    return now.problem ? { problem: now.problem } : { words: now.data?.words ?? [] };
  }, [store]);
  const words = useMemo((): WordsState => ({
    data: data && { words: data.words, skipped: { missing_id: 0, rows: [] } },
    topics: topicsByDay(data?.words ?? []),
    loading, kept, problem, refresh,
    offline: !online || problem?.kind === "offline",
    // 일본어 낱말은 시트에서만 고친다.
    put: () => undefined,
    notice: null,
    setNotice: () => undefined,
  }), [data, loading, kept, problem, refresh, online]);
  const japanese = useMemo((): JapaneseData => ({
    kanji: data?.kanji ?? [],
    byKanji: new Map(data?.kanji.map((each) => [each.kanji, each])),
    ready: data?.ready ?? null,
    skipped: data?.skipped ?? [],
  }), [data]);
  const studying = useMemo(
    () => ({ language: "ja" as const, course: createJapaneseCourse(data?.words ?? [], data?.kanji ?? []) }),
    [data],
  );
  return (
    <LanguageProvider value={studying}>
      <WordsContext value={words}>
        <JapaneseContext value={japanese}>{children}</JapaneseContext>
      </WordsContext>
    </LanguageProvider>
  );
}
