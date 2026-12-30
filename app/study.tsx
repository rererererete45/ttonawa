"use client";

import {
  createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode,
} from "react";
import { clock } from "@/lib/clock";
import { planJapanese } from "@/lib/japanese/curriculum";
import { createWordFinder, missedInPractice } from "@/lib/practice/link";
import { EMPTY_SETTINGS, type SettingsState, type SettingsStore } from "@/lib/settings/store";
import { openSettings, openStudy } from "@/lib/study/browser";
import { tuneMemory } from "@/lib/study/client";
import { historyIn } from "@/lib/study/history";
import { NO_PROOF, proofOn, type Proof } from "@/lib/study/proof";
import { DEFAULT_WEIGHTS } from "@/lib/study/schedule";
import { EMPTY_STUDY, type Study, type StudyState } from "@/lib/study/study";
import { planToday, type Plan } from "@/lib/study/today";
import { countReviews, wantsTuning } from "@/lib/study/tune";
import { kstDay } from "@/lib/time";
import { keep, readKept } from "./kept";
import { useLanguage } from "./language";
import { usePractice } from "./practice";
import { useRecords } from "./records";
import { useWords } from "./words/words-context";

interface Opened {
  study: Study;
  settings: SettingsStore;
}
const StudyContext = createContext<Opened | null>(null);

/** 기록이 바뀌면 추천에 쓸 상태를 다시 계산하고, 설정을 읽는다. */
export function StudyProvider({ account, children }: { account: string; children: ReactNode }) {
  const [opened, setOpened] = useState<Opened | null>(null);
  useEffect(() => {
    // 기기 저장소는 화면이 열린 뒤에만 쓸 수 있다.
    const timer = setTimeout(
      () => setOpened({ study: openStudy(account), settings: openSettings(account) }),
      0,
    );
    return () => clearTimeout(timer);
  }, [account]);
  return (
    <StudyContext value={opened}>
      {opened && <Memory account={account} {...opened} />}
      {children}
    </StudyContext>
  );
}

/** 설정을 이만큼 기다려도 모르면 기본값으로 계산한다. */
const SETTINGS_MS = 3_000;
/** 화면이 다 그려지고 한가해진 뒤에 맞춘다. */
const TUNE_MS = 4_000;
const tunedKey = (account: string) => `ttonawa.tuned.${account}`;

/**
 * 기억의 모양을 설정에서 받아 계산에 넘기고, 복습이 많이 늘었으면 서버에 다시 맞춰 달라고 한다 (명세서 6.1).
 * 하루에 한 번만 부탁한다. 실패해도 지금 쓰던 값으로 계속한다.
 */
function Memory({ account, study, settings }: Opened & { account: string }) {
  const { settings: { memoryModel }, known, problem } = useSyncExternalStore(settings.subscribe, settings.snapshot, noSettings);
  const { history, current } = useSyncExternalStore(study.subscribe, study.snapshot, noStudy);
  const { records } = useRecords();
  const today = useToday();
  const weights = memoryModel?.weights ?? DEFAULT_WEIGHTS;
  const isRead = known || problem !== null;
  useEffect(() => {
    const timer = setTimeout(() => study.use(weights), isRead ? 0 : SETTINGS_MS);
    return () => clearTimeout(timer);
  }, [study, weights, isRead]);
  const isCalm = known && current && records.hasRead && records.pending === 0 && records.sync.kind === "idle";
  const wants = useMemo(
    () => isCalm && today !== null && wantsTuning(countReviews(history), memoryModel, today), [isCalm, today, history, memoryModel],
  );
  useEffect(() => {
    if (!wants || !today) return;
    const timer = setTimeout(async () => {
      if (study.isSolving() || !navigator.onLine || readKept(tunedKey(account)) === today) return;
      keep(tunedKey(account), today);
      const result = await tuneMemory(account);
      if (result.kind === "ok") await settings.receive(result.body.settings);
    }, TUNE_MS);
    return () => clearTimeout(timer);
  }, [wants, today, account, study, settings]);
  return null;
}

const nothing = () => () => undefined;
const noStudy = () => EMPTY_STUDY;
const noSettings = () => EMPTY_SETTINGS;

/** 보고 있는 언어의 기록만 돌려준다. */
export function useStudy(): StudyState & { study: Study | null } {
  const study = useContext(StudyContext)?.study ?? null;
  const state = useSyncExternalStore(study?.subscribe ?? nothing, study?.snapshot ?? noStudy, noStudy);
  return { ...state, history: historyIn(state.history, useLanguage()), study };
}

export function useSettings(): SettingsState & { store: SettingsStore | null } {
  const store = useContext(StudyContext)?.settings ?? null;
  const state = useSyncExternalStore(store?.subscribe ?? nothing, store?.snapshot ?? noSettings, noSettings);
  return { ...state, store };
}

const DAY_CHECK_MS = 10_000;

function watchDay(changed: () => void) {
  const timer = setInterval(changed, DAY_CHECK_MS);
  document.addEventListener("visibilitychange", changed);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", changed);
  };
}

/** 한국 시간의 오늘. 화면을 켜 둔 채 자정을 넘기면 바뀐다. 서버에서 그릴 때는 모른다. */
export const useToday = (): string | null =>
  useSyncExternalStore(watchDay, () => kstDay(clock.now()), () => null);

/** 다른 기기의 기록을 확인하는 일이 이보다 오래 걸리면 알고 있는 기록으로 시작할 수 있게 한다. */
const PATIENCE_MS = 5_000;

/**
 * loading: 준비하는 중, unread: 시트의 기록을 읽지 못해 추천할 수 없음,
 * checking: 이 기기의 기록으로 만들었고 다른 기기의 기록을 확인하는 중. 보여 주기만 하고 시작은 ready까지 기다린다.
 */
export type Readiness = "ready" | "checking" | "loading" | "unread";

/** 추천을 만들 만큼 기록과 설정을 읽었는가 */
export function useReadiness(): Readiness {
  const { records } = useRecords();
  const { known, problem } = useSettings();
  const [patient, setPatient] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setPatient(false), PATIENCE_MS);
    return () => clearTimeout(timer);
  }, []);
  // 기록을 모르고 추천하면 이미 외운 단어를 처음 보는 단어로 낸다.
  if (records.ready && records.checked && !records.hasRead) return "unread";
  if (!records.hasRead || !(known || problem !== null || !patient)) return "loading";
  return records.checked || !patient ? "ready" : "checking";
}

/** 오늘 본 단어를 외웠는지. 기록을 다 계산하기 전에는 빈 것이다. */
export function useProof(): Proof {
  const { records } = useRecords();
  const { history, current } = useStudy();
  const today = useToday();
  return useMemo(
    () => (current && today ? proofOn(records.entries, history, today) : NO_PROOF),
    [records.entries, history, current, today],
  );
}

export type PlanState = { plan: Plan; state: "ready" | "checking" } | { plan: null; state: "loading" | "unread" };

/** 무거운 계산이라 한 화면에서 한 번만 부르고, 문제를 푸는 동안에는 부르지 않는다. */
export function usePlan(): PlanState {
  const { data, topics } = useWords();
  const { history, current } = useStudy();
  const { settings } = useSettings();
  const practice = usePractice();
  const today = useToday();
  const readiness = useReadiness();
  const proof = useProof();
  const isJapanese = useLanguage() === "ja";

  // 다 읽기 전에는 만들지 않는다. 단어 5천 개를 하나씩 보는 일이라 올 때마다 하면 화면이 늦게 열린다.
  const words = current && readiness !== "loading" && readiness !== "unread" ? data?.words : undefined;
  const find = useMemo(() => createWordFinder(isJapanese ? [] : (words ?? [])), [words, isJapanese]);
  const missed = useMemo(
    () => missedInPractice(isJapanese ? [] : (practice.questions ?? []), practice.history, find),
    [practice.questions, practice.history, find, isJapanese],
  );
  const plan = useMemo(() => {
    if (!words || !today) return null;
    return isJapanese
      ? planJapanese({ words, topics, history, today, proof })
      : planToday({ words, topics, history, settings, today, missed, proof });
  }, [words, topics, history, settings, today, missed, proof, isJapanese]);
  if (readiness === "unread") return { plan: null, state: "unread" };
  return plan && readiness !== "loading" ? { plan, state: readiness } : { plan: null, state: "loading" };
}
