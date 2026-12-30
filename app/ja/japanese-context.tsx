"use client";

import {
  createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode,
} from "react";
import { LanguageProvider } from "@/app/language";
import { useSettings } from "@/app/study";
import { watchOnline, WordsContext, type WordsState } from "@/app/words/words-context";
import { openJapanese } from "@/lib/japanese/browser";
import { calendarOf, dayName, decksIn, type Calendar, type CourseDay } from "@/lib/japanese/calendar";
import { createJapaneseCourse } from "@/lib/japanese/course";
import { stagesIn, type CoursePlan } from "@/lib/japanese/pace";
import type { Deck, Kanji, SkippedLine } from "@/lib/japanese/rules";
import { NO_JAPANESE, type JapaneseStore } from "@/lib/japanese/store";
import type { Word } from "@/lib/words/rules";

interface JapaneseData {
  /** day는 커리큘럼의 날이다. 한자를 하지 않으면 모두 0이다. */
  kanji: readonly Kanji[];
  byKanji: ReadonlyMap<string, Kanji>;
  days: readonly CourseDay[];
  /** 시트에 있는 단어장 */
  available: readonly Deck[];
  /** 날수를 바꿨을 때의 커리큘럼. 저장하기 전에 미리 보인다. */
  preview: (plan: CoursePlan) => Calendar;
  /** 시트에 일본어 탭이 있는가. 아직 모르면 null */
  ready: boolean | null;
  skipped: readonly SkippedLine[];
}
const JapaneseContext = createContext<JapaneseData>({
  kanji: [], byKanji: new Map(), days: [], available: [], ready: null, skipped: [],
  preview: () => ({ days: [], words: [], kanji: [] }),
});
export const useJapanese = (): JapaneseData => useContext(JapaneseContext);

const nothing = () => () => undefined;
const none = () => NO_JAPANESE;
const NO_WORDS: readonly Word[] = [];
const NO_KANJI: readonly Kanji[] = [];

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
  const { settings: { japanesePlan } } = useSettings();
  const [allWords, allKanji] = [data?.words ?? NO_WORDS, data?.kanji ?? NO_KANJI];
  const available = useMemo(() => decksIn(allWords), [allWords]);
  const preview = useCallback(
    (plan: CoursePlan) => calendarOf(allWords, allKanji, stagesIn(plan, available)), [allWords, allKanji, available],
  );
  const calendar = useMemo(() => preview(japanesePlan), [preview, japanesePlan]);
  const words = useMemo((): WordsState => ({
    data: data && { words: [...calendar.words], skipped: { missing_id: 0, rows: [] } },
    topics: new Map(calendar.days.map((each) => [each.day, dayName(each)])),
    loading, kept, problem, refresh,
    offline: !online || problem?.kind === "offline",
    // 일본어 낱말은 시트에서만 고친다.
    put: () => undefined,
    notice: null,
    setNotice: () => undefined,
  }), [data, calendar, loading, kept, problem, refresh, online]);
  const japanese = useMemo((): JapaneseData => ({
    kanji: calendar.kanji,
    byKanji: new Map(calendar.kanji.map((each) => [each.kanji, each])),
    days: calendar.days, available, preview,
    ready: data?.ready ?? null,
    skipped: data?.skipped ?? [],
  }), [data, calendar, available, preview]);
  const studying = useMemo(
    () => ({ language: "ja" as const, course: createJapaneseCourse(allWords, allKanji) }),
    [allWords, allKanji],
  );
  return (
    <LanguageProvider value={studying}>
      <WordsContext value={words}>
        <JapaneseContext value={japanese}>{children}</JapaneseContext>
      </WordsContext>
    </LanguageProvider>
  );
}
