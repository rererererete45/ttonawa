"use client";

import {
  createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode,
} from "react";
import { isDictation } from "@/lib/logs/rules";
import { openQuestions } from "@/lib/practice/browser";
import { NO_PRACTICE, practiceHistoryOf, type PracticeHistory } from "@/lib/practice/history";
import { NO_QUESTIONS, type QuestionsState, type QuestionStore } from "@/lib/practice/store";
import { useRecords } from "./records";

export interface PracticeState extends QuestionsState {
  /** 푼 문제마다의 상태. 못 올린 기록까지 넣어 계산한다. */
  history: PracticeHistory;
  /** 듣기에서 빈칸을 채운 줄마다의 상태 */
  listened: PracticeHistory;
}
const PracticeContext = createContext<PracticeState>({ ...NO_QUESTIONS, history: NO_PRACTICE, listened: NO_PRACTICE });

const nothing = () => () => undefined;
const none = () => NO_QUESTIONS;

/** 실전 문제를 기기에서 꺼내고, 기록에서 문제마다의 상태를 계산한다. */
export function PracticeProvider({ account, children }: { account: string; children: ReactNode }) {
  const [store, setStore] = useState<QuestionStore | null>(null);
  useEffect(() => {
    // 기기 저장소는 화면이 열린 뒤에만 쓸 수 있다.
    const timer = setTimeout(() => setStore(openQuestions(account)), 0);
    return () => clearTimeout(timer);
  }, [account]);
  const loaded = useSyncExternalStore(store?.subscribe ?? nothing, store?.snapshot ?? none, none);
  const { entries } = useRecords().records;
  const history = useMemo(() => practiceHistoryOf(entries), [entries]);
  const listened = useMemo(() => practiceHistoryOf(entries, isDictation), [entries]);
  const state = useMemo(() => ({ ...loaded, history, listened }), [loaded, history, listened]);
  return <PracticeContext value={state}>{children}</PracticeContext>;
}

export const usePractice = (): PracticeState => useContext(PracticeContext);
