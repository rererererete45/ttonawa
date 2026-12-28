"use client";

import { useState } from "react";
import { LoadStatus } from "@/app/words/load-status";
import { useWords } from "@/app/words/words-context";
import { retryMissed, startSession, type Session } from "@/lib/quiz/session";
import type { Word } from "@/lib/words/rules";
import { saveSetup } from "./device";
import { QuizResult } from "./quiz-result";
import { QuizRound } from "./quiz-round";
import { QuizSetup } from "./quiz-setup";

export function QuizScreen() {
  const { data, topics } = useWords();
  /** 시작할 때의 단어로 끝까지 푼다. 그사이 목록이 새로 와도 문제가 바뀌지 않는다. */
  const [session, setSession] = useState<Session | null>(null);

  if (session && session.phase !== "done") {
    return <QuizRound session={session} onChange={setSession} onQuit={() => setSession(null)} />;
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
      {data && (
        <QuizSetup
          words={data.words}
          topics={topics}
          onStart={(setup, chosen: readonly Word[]) => {
            saveSetup(setup);
            const seed = crypto.getRandomValues(new Uint32Array(1))[0];
            setSession(startSession(data.words, chosen, setup.count, seed));
          }}
        />
      )}
    </main>
  );
}
