"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { RecordStatus } from "@/app/records";
import { usePlan } from "@/app/study";
import { countFirstTry, missedWords, type Session } from "@/lib/quiz/session";

export function QuizResult({
  session, reasons, onRetry, onNew,
}: {
  session: Session;
  /** 오늘의 추천이면 단어마다 추천한 이유 */
  reasons: ReadonlyMap<string, string> | null;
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
      {reasons && <TodayLeft />}
      <div className="actions">
        {again > 0 && (
          <button type="button" className="primary" onClick={onRetry}>
            틀린 것만 다시
          </button>
        )}
        {reasons ? (
          <Link className={again > 0 ? "button" : "button primary"} href="/">
            오늘 화면 보기
          </Link>
        ) : (
          <button type="button" className={again > 0 ? undefined : "primary"} onClick={onNew}>
            범위 다시 고르기
          </button>
        )}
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
      {reasons && (
        <details className="wrong-note">
          <summary>나온 단어 {reasons.size}개와 까닭 보기</summary>
          <ul className="word-rows">
            {[...reasons].map(([id, reason]) => {
              const { word } = session.pool.entries.get(id)!;
              return (
                <li key={id}>
                  <b lang="en">{word.word}</b>
                  <span>{word.meaning}</span>
                  <small>{reason}</small>
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </main>
  );
}

function TodayLeft() {
  const { plan } = usePlan();
  if (!plan) return null;
  return (
    <p>
      {plan.left === 0
        ? "오늘 몫을 마쳤어요. 더 풀고 싶으면 오늘 화면에서 이어 갈 수 있어요."
        : `오늘 몫이 ${plan.left}개 남았어요.`}
    </p>
  );
}
