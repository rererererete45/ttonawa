"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RecordStatus, useRecords } from "@/app/records";
import { usePlan, useStudy } from "@/app/study";
import { LoadStatus } from "@/app/words/load-status";
import { useWords } from "@/app/words/words-context";
import { clock } from "@/lib/clock";
import { deviceOf, toLogEntry, type Run } from "@/lib/logs/entry";
import { holdLock, QUIZ_LOCK, QUIZ_SCREEN_LOCK } from "@/lib/offline/pages";
import { retryMissed, startSession, type Answer, type Session } from "@/lib/quiz/session";
import { reasonText } from "@/lib/study/priority";
import type { Plan } from "@/lib/study/today";
import type { Word } from "@/lib/words/rules";
import { saveSetup } from "./device";
import { QuizResult } from "./quiz-result";
import { QuizRound } from "./quiz-round";
import { QuizSetup, type QuizScope } from "./quiz-setup";
import { QuizTabs } from "./quiz-tabs";

const newRun = (scope: Run["scope"]): Run => ({
  session_id: crypto.randomUUID(),
  scope,
  device: deviceOf(navigator.userAgent),
});

const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];

export function QuizScreen({ initialScope }: { initialScope: QuizScope }) {
  const { data, topics } = useWords();
  const { recorder } = useRecords();
  const { study } = useStudy();
  const { plan } = usePlan();
  /** 시작할 때의 단어로 끝까지 푼다. 그사이 목록이 새로 와도 문제가 바뀌지 않는다. */
  const [session, setSession] = useState<Session | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [scope, setScope] = useState(initialScope);
  /** 추천한 이유. 시작할 때의 것을 끝까지 쓴다. 추천이 아니면 null */
  const [reasons, setReasons] = useState<ReadonlyMap<string, string> | null>(null);

  const solving = session !== null && session.phase !== "done";
  // 푸는 동안에는 다른 창에서도 새 버전으로 바꾸지 않게 한다.
  useEffect(() => holdLock(QUIZ_SCREEN_LOCK), []);
  useEffect(() => (solving ? holdLock(QUIZ_LOCK) : undefined), [solving]);
  useEffect(() => {
    if (!solving || !recorder) return;
    const end = study?.begin();
    // 끝까지 풀었거나, 끝내기나 다른 화면으로 나가면 모아 둔 답을 올린다.
    return () => {
      end?.();
      void recorder.sync();
    };
  }, [solving, recorder, study]);

  const onAnswer = useCallback(
    (answer: Answer, word: Word) => {
      recorder?.record(toLogEntry(answer, word, run!, clock.now(), crypto.randomUUID()));
      study?.touch();
    },
    [recorder, study, run],
  );

  const words = data?.words;
  const startPlan = useCallback(
    ({ picks }: Plan) => {
      if (!words) return;
      setRun(newRun("today"));
      setReasons(new Map(picks.map(({ word, reason }) => [word.word_id, reasonText(reason)])));
      // 급한 단어부터 내서, 중간에 그만둬도 먼저 볼 것을 본다.
      setSession(startSession(words, picks.map(({ word }) => word), 0, newSeed(), "given"));
    },
    [words],
  );

  /** 오늘 화면의 `시작하기`로 왔으면 준비되는 대로 한 번 시작한다. */
  const started = useRef(false);
  useEffect(() => {
    if (initialScope !== "today" || started.current || !plan || !recorder) return;
    const timer = setTimeout(() => {
      started.current = true;
      if (!new URLSearchParams(window.location.search).has("start")) return;
      // 새로 고치거나 돌아왔을 때 또 시작하지 않게 한다.
      window.history.replaceState(null, "", "/quiz?scope=today");
      if (plan.picks.length > 0) startPlan(plan);
    }, 0);
    return () => clearTimeout(timer);
  }, [initialScope, plan, recorder, startPlan]);

  if (session && solving) {
    return (
      <QuizRound
        session={session}
        reasons={reasons}
        onChange={setSession}
        onAnswer={onAnswer}
        onQuit={() => setSession(null)}
      />
    );
  }
  if (session) {
    return (
      <QuizResult
        session={session}
        reasons={reasons}
        onRetry={() => setSession(retryMissed(session))}
        onNew={() => setSession(null)}
      />
    );
  }
  return (
    <main className="quiz">
      <h1>시험</h1>
      <QuizTabs here="/quiz" />
      <LoadStatus />
      <RecordStatus />
      {/* 답을 남길 준비가 된 뒤에 시작할 수 있게 한다. */}
      {data && recorder && (
        <QuizSetup
          words={data.words}
          topics={topics}
          scope={scope}
          onScope={setScope}
          onStartPlan={startPlan}
          onStart={(setup, chosen: readonly Word[]) => {
            saveSetup(setup);
            setRun(newRun(scope));
            setReasons(null);
            setSession(startSession(data.words, chosen, setup.count, newSeed()));
          }}
        />
      )}
    </main>
  );
}
