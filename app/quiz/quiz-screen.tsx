"use client";

import { useCallback, useEffect, useState } from "react";
import { RecordStatus, useRecords } from "@/app/records";
import { LoadStatus } from "@/app/words/load-status";
import { useWords } from "@/app/words/words-context";
import { deviceOf, toLogEntry, type Run } from "@/lib/logs/entry";
import { retryMissed, startSession, type Answer, type Session } from "@/lib/quiz/session";
import type { Word } from "@/lib/words/rules";
import { saveSetup } from "./device";
import { QuizResult } from "./quiz-result";
import { QuizRound } from "./quiz-round";
import { QuizSetup, type QuizScope } from "./quiz-setup";

const newRun = (scope: Run["scope"]): Run => ({
  session_id: crypto.randomUUID(),
  scope,
  device: deviceOf(navigator.userAgent),
});

export function QuizScreen({ initialScope }: { initialScope: QuizScope }) {
  const { data, topics } = useWords();
  const { recorder } = useRecords();
  /** 시작할 때의 단어로 끝까지 푼다. 그사이 목록이 새로 와도 문제가 바뀌지 않는다. */
  const [session, setSession] = useState<Session | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [scope, setScope] = useState(initialScope);

  const solving = session !== null && session.phase !== "done";
  useEffect(() => {
    if (!solving || !recorder) return;
    // 끝까지 풀었거나, 끝내기나 다른 화면으로 나가면 모아 둔 답을 올린다.
    return () => void recorder.sync();
  }, [solving, recorder]);

  const onAnswer = useCallback(
    (answer: Answer, word: Word) =>
      recorder?.record(toLogEntry(answer, word, run!, Date.now(), crypto.randomUUID())),
    [recorder, run],
  );

  if (session && solving) {
    return (
      <QuizRound
        session={session}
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
        onRetry={() => setSession(retryMissed(session))}
        onNew={() => setSession(null)}
      />
    );
  }
  return (
    <main className="quiz">
      <h1>시험</h1>
      <LoadStatus />
      <RecordStatus />
      {/* 답을 남길 준비가 된 뒤에 시작할 수 있게 한다. */}
      {data && recorder && (
        <QuizSetup
          words={data.words}
          topics={topics}
          scope={scope}
          onScope={setScope}
          onStart={(setup, chosen: readonly Word[]) => {
            saveSetup(setup);
            const seed = crypto.getRandomValues(new Uint32Array(1))[0];
            setRun(newRun(scope));
            setSession(startSession(data.words, chosen, setup.count, seed));
          }}
        />
      )}
    </main>
  );
}
