"use client";

import { useCallback, useEffect, useState } from "react";
import { useJapanese } from "@/app/ja/japanese-context";
import { NoSheet } from "@/app/ja/no-sheet";
import { useCourse, useLanguage } from "@/app/language";
import { moveTo } from "@/app/motion";
import { RecordStatus, useRecords } from "@/app/records";
import { useProof, useStudy } from "@/app/study";
import { LoadStatus } from "@/app/words/load-status";
import { useWords } from "@/app/words/words-context";
import { clock } from "@/lib/clock";
import { deviceOf, toLogEntry, type Run } from "@/lib/logs/entry";
import { isMoving } from "@/lib/motion";
import { holdLock, QUIZ_LOCK, QUIZ_SCREEN_LOCK } from "@/lib/offline/pages";
import { createRandom } from "@/lib/quiz/random";
import { retryMissed, startSession, type Answer, type Session } from "@/lib/quiz/session";
import { chooseFrom, createCoach } from "@/lib/study/coach";
import { reasonText } from "@/lib/study/priority";
import type { Plan } from "@/lib/study/today";
import { kstDay } from "@/lib/time";
import type { Word } from "@/lib/words/rules";
import { extrasOn, saveSetup } from "./device";
import { QuizResult } from "./quiz-result";
import { QuizRound } from "./quiz-round";
import { QuizSetup, type QuizScope } from "./quiz-setup";

const newRun = (scope: Run["scope"]): Run => ({
  session_id: crypto.randomUUID(),
  scope,
  device: deviceOf(navigator.userAgent),
});

const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];

export function QuizScreen({ initialScope }: { initialScope: QuizScope }) {
  const { data, topics } = useWords();
  const { recorder } = useRecords();
  const { study, history } = useStudy();
  const proof = useProof();
  const course = useCourse();
  const language = useLanguage();
  // 영어에서는 언제나 null이다.
  const { ready } = useJapanese();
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
      const start = () => {
        setRun(newRun("today"));
        setReasons(new Map(picks.map(({ word, reason }) => [word.word_id, reasonText(reason)])));
        // 급한 단어부터 내서, 중간에 그만둬도 먼저 볼 것을 본다.
        setSession(startSession(words, picks.map(({ word }) => word), newSeed(), {
          order: "given", course, coach: createCoach(history, words, proof), extras: extrasOn(),
        }));
      };
      // 오늘 화면에서 왔으면 이미 올라오는 중이다. 그 움직임에 문제가 담기게 바로 바꾼다.
      if (isMoving()) start();
      else moveTo("present", start);
    },
    [words, history, proof, course],
  );

  if (session && solving) {
    return (
      <QuizRound
        session={session}
        reasons={reasons}
        onChange={setSession}
        onAnswer={onAnswer}
        onQuit={() => moveTo("dismiss", () => setSession(null))}
      />
    );
  }
  if (session) {
    return (
      <QuizResult
        session={session}
        sessionId={run!.session_id}
        reasons={reasons}
        onRetry={() => moveTo("present", () => setSession(retryMissed(session)))}
        onNew={() => moveTo("dismiss", () => setSession(null))}
        onStartPlan={startPlan}
      />
    );
  }
  return (
    <main className="quiz">
      <h1>{language === "ja" ? "일본어 시험" : "단어 시험"}</h1>
      <LoadStatus />
      <RecordStatus onlyLeft />
      {/* 답을 남길 준비가 된 뒤에 시작할 수 있게 한다. */}
      {ready === false && <NoSheet />}
      {data && recorder && ready !== false && (
        <QuizSetup
          words={data.words}
          topics={topics}
          scope={scope}
          onScope={setScope}
          onStartPlan={startPlan}
          onStart={(setup, chosen: readonly Word[]) => {
            saveSetup(language, setup);
            const random = createRandom(newSeed());
            const picked = chooseFrom(chosen, setup.count, history, kstDay(clock.now()), random);
            moveTo("present", () => {
              setRun(newRun(scope));
              setReasons(null);
              setSession(startSession(data.words, picked, newSeed(), {
                course, coach: createCoach(history, data.words, proof), extras: extrasOn(),
              }));
            });
          }}
        />
      )}
    </main>
  );
}
