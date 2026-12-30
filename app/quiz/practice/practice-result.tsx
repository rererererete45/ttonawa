"use client";

import { useEffect, useRef } from "react";
import { MoveLink } from "@/app/move-link";
import { usePracticePlan } from "@/app/practice-plan";
import { RecordStatus } from "@/app/records";
import { useToday } from "@/app/study";
import { GOAL_SECONDS, RETRY_DAYS } from "@/lib/practice/config";
import { KIND_NAMES, KINDS, LETTERS } from "@/lib/practice/rules";
import { isKnown, type PracticeSession } from "@/lib/practice/session";
import { addDays, dayLabel } from "@/lib/time";
import { Score } from "../score";
import { Steps } from "./explanation";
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
  const inTime = solved.filter(({ question, answer }) => isKnown(answer) && answer.ms <= GOAL_SECONDS[question.kind] * 1000).length;
  const kinds = KINDS.flatMap((kind) => {
    const mine = solved.filter(({ question }) => question.kind === kind);
    return mine.length > 0 ? [{ kind, total: mine.length, right: mine.filter(({ answer }) => isKnown(answer)).length }] : [];
  });
  /** 가장 많이 틀린 유형. 하나씩만 틀렸으면 고르지 않는다. */
  const [weakest] = kinds.filter(({ total, right }) => total - right > 1).sort((a, b) => (b.total - b.right) - (a.total - a.right));
  return (
    <main className="result practice-result">
      <section className="desk">
        <h1 ref={heading} tabIndex={-1}>
          {solved.length}문제를 풀었어요
        </h1>
        <Score clean={solved.length - missed.length} missed={missed.length - guessed} />
        {guessed > 0 && <p>찍어서 맞힘 {guessed}개</p>}
        {isPlan && plan && (
          <p>{plan.left === 0 ? "오늘 실전 문제를 마쳤어요." : `오늘 몫이 ${plan.left}문제 남았어요.`}</p>
        )}
        <div className="actions">
          <button type="button" className={isPlan ? undefined : "primary"} onClick={onNew}>
            {isPlan ? "더 풀기" : "범위 다시 고르기"}
          </button>
          {isPlan && (
            <MoveLink className="button primary" href="/" move="dismiss">
              오늘 화면 보기
            </MoveLink>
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
              <dt>목표 시간 안에 맞힘</dt>
              <dd>
                {solved.length}개 중 {inTime}개
              </dd>
            </div>
            <div>
              <dt>한 문제에 보통</dt>
              <dd>{Math.max(1, Math.round(times[Math.floor(times.length / 2)] / 1000))}초</dd>
            </div>
          </dl>
          {weakest && (
            <div className="panel weakest">
              <p>
                이번에는 <b>{KIND_NAMES[weakest.kind]}</b> 문제를 가장 많이 틀렸어요. 다음에 풀기 전에 순서를 한 번 더 읽어 보세요.
              </p>
              <Steps kind={weakest.kind} startsOpen />
            </div>
          )}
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
