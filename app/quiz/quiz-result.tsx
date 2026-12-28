"use client";

import { useEffect, useRef } from "react";
import { RecordStatus } from "@/app/records";
import { countFirstTry, missedWords, type Session } from "@/lib/quiz/session";

export function QuizResult({
  session, onRetry, onNew,
}: {
  session: Session;
  onRetry: () => void;
  onNew: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const missed = missedWords(session);
  const again = missedWords(session, session.roundStart).length;
  return (
    <main className="quiz result">
      <h1 ref={heading} tabIndex={-1}>
        시험을 마쳤어요
      </h1>
      <p className="score">
        {session.total}개 중 <strong>{countFirstTry(session)}개</strong>를 한 번에 맞혔어요.
      </p>
      {session.round > 1 && (
        <p className="after-retry">
          {again > 0
            ? `다시 풀면서 ${again}개를 또 틀렸어요.`
            : "틀린 단어를 다시 풀어 모두 한 번에 맞혔어요."}
        </p>
      )}
      <div className="actions">
        {again > 0 && (
          <button type="button" className="primary" onClick={onRetry}>
            틀린 것만 다시
          </button>
        )}
        <button type="button" className={again > 0 ? undefined : "primary"} onClick={onNew}>
          범위 다시 고르기
        </button>
      </div>
      <RecordStatus />
      {missed.length > 0 && (
        <section aria-labelledby="missed-title">
          <h2 id="missed-title">틀린 단어 {missed.length}개</h2>
          <ul className="word-rows">
            {missed.map(({ word, count }) => (
              <li key={word.word_id}>
                <b lang="en">{word.word}</b>
                <span>{word.meaning}</span>
                <em>{count}번 틀림</em>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
