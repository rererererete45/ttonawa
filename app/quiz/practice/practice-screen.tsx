"use client";

import { useCallback, useEffect, useState } from "react";
import { moveTo } from "@/app/motion";
import { usePractice } from "@/app/practice";
import { RecordStatus, useRecords } from "@/app/records";
import { SetupSkeleton } from "@/app/skeleton";
import { useStudy } from "@/app/study";
import { SignInLink } from "@/app/words/load-status";
import { clock } from "@/lib/clock";
import { deviceOf, type Run } from "@/lib/logs/entry";
import { holdLock, QUIZ_LOCK } from "@/lib/offline/pages";
import type { PracticePick } from "@/lib/practice/plan";
import type { Question } from "@/lib/practice/rules";
import {
  startPractice, toCauseEntry, toGuessEntry, toPracticeEntry, type PracticeAnswer, type PracticeSession,
} from "@/lib/practice/session";
import { PracticeResult } from "./practice-result";
import { PracticeRound } from "./practice-round";
import { PracticeSetup } from "./practice-setup";

export function PracticeScreen() {
  const { questions, loading, problem, ready, skipped } = usePractice();
  const { recorder } = useRecords();
  const { study } = useStudy();
  /** 시작할 때의 문제로 끝까지 푼다. 그사이 문제가 새로 와도 바뀌지 않는다. */
  const [session, setSession] = useState<PracticeSession | null>(null);
  const [run, setRun] = useState<Run | null>(null);

  const solving = session !== null && session.phase !== "done";
  // 푸는 동안에는 다른 창에서도 새 버전으로 바꾸지 않게 한다.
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

  const start = useCallback((picks: readonly PracticePick[], scope: Run["scope"]) => {
    if (picks.length === 0) return;
    moveTo("present", () => {
      setRun({ session_id: crypto.randomUUID(), scope, device: deviceOf(navigator.userAgent) });
      setSession(startPractice(picks));
    });
  }, []);
  const quit = () => moveTo("dismiss", () => setSession(null));
  const onAnswer = useCallback(
    (answer: PracticeAnswer, question: Question) =>
      recorder?.record(toPracticeEntry(answer, question, run!, clock.now(), crypto.randomUUID())),
    [recorder, run],
  );
  const onGuess = useCallback(
    (answer: PracticeAnswer, question: Question) =>
      recorder?.record(toGuessEntry(answer, question, run!, clock.now(), crypto.randomUUID())),
    [recorder, run],
  );

  const onCause = useCallback(
    (answer: PracticeAnswer, question: Question) =>
      recorder?.record(toCauseEntry(answer.cause!, answer, question, run!, clock.now(), crypto.randomUUID())),
    [recorder, run],
  );

  if (session && solving) {
    return (
      <PracticeRound
        session={session} onChange={setSession} onAnswer={onAnswer} onGuess={onGuess} onCause={onCause}
        onQuit={quit}
      />
    );
  }
  if (session) {
    return <PracticeResult session={session} isPlan={run?.scope === "today"} onNew={quit} />;
  }
  return (
    <main className="quiz">
      <h1>실전 문제</h1>
      {problem?.kind === "signed_out" && (
        <div className="problem" role="alert">
          <p>로그인이 만료돼 문제를 새로 읽지 못했어요.</p>
          <SignInLink />
        </div>
      )}
      {problem?.kind === "error" && (
        <p className="problem" role="alert">{problem.message}</p>
      )}
      {problem?.kind === "offline" && !questions && (
        <p className="problem" role="alert">
          이 기기에 저장된 문제가 없어요. 인터넷에 연결되면 문제를 읽어요.
        </p>
      )}
      {!questions && loading && (
        <SetupSkeleton label="실전 문제를 읽는 중이에요" />
      )}
      {questions?.length === 0 && (
        <div className="empty-note">
          <h2>실전 문제가 아직 없어요</h2>
          <p>
            {ready
              ? "시트의 questions 탭이 비어 있어요. 문제를 넣고 앱을 다시 열어 주세요."
              : "시트에 questions 탭이 생기면 여기에 문제가 나와요. 탭을 넣은 뒤 앱을 다시 열어 주세요."}
          </p>
        </div>
      )}
      {skipped > 0 && <p className="hint">시트에서 읽지 못한 문제가 {skipped}개 있어요.</p>}
      <RecordStatus onlyLeft />
      {/* 답을 남길 준비가 된 뒤에 시작할 수 있게 한다. */}
      {questions && questions.length > 0 && recorder && <PracticeSetup questions={questions} onStart={start} />}
    </main>
  );
}
