"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { usePracticePlan } from "@/app/practice-plan";
import { RecordStatus } from "@/app/records";
import { useToday } from "@/app/study";
import { RETRY_DAYS } from "@/lib/practice/config";
import { KIND_NAMES, KINDS, LETTERS } from "@/lib/practice/rules";
import { isKnown, type PracticeSession } from "@/lib/practice/session";
import { addDays, dayLabel } from "@/lib/time";
import { Piles } from "../quiz-result";
import { QuestionText } from "./question-text";

export function PracticeResult({
  session: { picks, answers }, isPlan, onNew,
}: {
  session: PracticeSession;
  /** 오늘의 추천으로 풀었는가 */
  isPlan: boolean;
  onNew: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const today = useToday();
  const { plan } = usePracticePlan();
  const solved = picks.map(({ question }, index) => ({ question, answer: answers[index] }));
  /** 틀렸거나 찍어서 다시 나올 문제 */
  const missed = solved.filter(({ answer }) => !isKnown(answer));
  const guessed = missed.filter(({ answer }) => answer.guessed).length;
  const times = answers.map(({ ms }) => ms).sort((a, b) => a - b);
  const kinds = KINDS.flatMap((kind) => {
    const mine = solved.filter(({ question }) => question.kind === kind);
    return mine.length > 0 ? [{ kind, total: mine.length, right: mine.filter(({ answer }) => isKnown(answer)).length }] : [];
  });
  return (
    <main className="result practice-result">
      <section className="desk">
        <h1 ref={heading} tabIndex={-1}>
          {solved.length}문제를 풀었어요
        </h1>
        <Piles clean={solved.length - missed.length} missed={missed.length - guessed} />
        {guessed > 0 && <p>찍어서 맞힘 {guessed}개</p>}
        {isPlan && plan && (
          <p>{plan.left === 0 ? "오늘 실전 문제를 마쳤어요." : `오늘 몫이 ${plan.left}문제 남았어요.`}</p>
        )}
        <div className="actions">
          <button type="button" className={isPlan ? undefined : "primary"} onClick={onNew}>
            {isPlan ? "더 풀기" : "범위 다시 고르기"}
          </button>
          {isPlan && (
            <Link className="button primary" href="/">
              오늘 화면 보기
            </Link>
          )}
        </div>
      </section>
      <div className="page">
        <RecordStatus />
        <section aria-labelledby="kinds-title">
          <h2 id="kinds-title">유형마다 맞힌 수</h2>
          <dl className="facts cells">
            {kinds.map(({ kind, total, right }) => (
              <div key={kind}>
                <dt>{KIND_NAMES[kind]}</dt>
                <dd>
                  {total}개 중 {right}개
                </dd>
              </div>
            ))}
            <div>
              <dt>한 문제에 보통</dt>
              <dd>{Math.max(1, Math.round(times[Math.floor(times.length / 2)] / 1000))}초</dd>
            </div>
          </dl>
        </section>
        {missed.length > 0 && (
          <section aria-labelledby="missed-title">
            <h2 id="missed-title">다시 볼 문제 {missed.length}개</h2>
            {today && (
              <p className="hint">
                답을 외워서 맞히지 않게 바로 다시 내지 않고, {RETRY_DAYS[0]}일 뒤인{" "}
                {dayLabel(addDays(today, RETRY_DAYS[0]))}부터 오늘의 추천에 나와요.
              </p>
            )}
            <ul className="missed-questions">
              {missed.map(({ question, answer }) => (
                <li key={question.question_id}>
                  {answer.guessed && <p className="guessed">찍어서 맞혔어요</p>}
                  <div className="sentence" lang="en">
                    <QuestionText question={question} picked={answer.picked} />
                  </div>
                  {(question.note || question.ko) && (
                    <details>
                      <summary>해설 보기</summary>
                      {question.ko && <p>{question.ko}</p>}
                      {question.note && (
                        <p>
                          {question.options.map((option, at) => `(${LETTERS[at]}) ${option}`).join("  ")}
                          <br />
                          {question.note}
                        </p>
                      )}
                    </details>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
