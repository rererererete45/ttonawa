"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, type CSSProperties } from "react";
import { Fold } from "@/app/fold";
import { RecordStatus } from "@/app/records";
import { usePlan, useStudy, useToday } from "@/app/study";
import { countFirstTry, missedWords, type QuestionType, type Session } from "@/lib/quiz/session";
import { reviewOf, type Review } from "@/lib/quiz/review";
import { nextDays } from "@/lib/study/memory";
import { dayLabel, daysBetween } from "@/lib/time";

const TYPE_NAMES: Record<QuestionType, string> = {
  en2ko: "뜻 고르기",
  ko2en: "단어 고르기",
  type: "영어로 쓰기",
};
/** 이보다 많이 풀면 한 문제가 너무 가늘어져 흐름을 그리지 않는다. */
const FLOW_MOST = 100;
const DAYS_SHOWN = 4;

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
  const review = useMemo(() => reviewOf(session), [session]);
  const clean = countFirstTry(session);
  return (
    <main className="result">
      <section className="desk">
        <h1 ref={heading} tabIndex={-1}>
          시험을 마쳤어요
        </h1>
        <Piles clean={clean} missed={session.total - clean} />
        {session.round > 1 && (
          <p>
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
      </section>
      <div className="page">
        <RecordStatus />
        <Flow review={review} />
        <Returning ids={review.first.map(({ word_id }) => word_id)} />
        {missed.length > 0 && (
          <section aria-labelledby="missed-title">
            <h2 id="missed-title">틀린 단어 {missed.length}개</h2>
            <ul className="word-rows cells">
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
          <Fold id="quiz.reasons" title={`나온 단어 ${reasons.size}개와 까닭`} startsOpen={false}>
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
          </Fold>
        )}
      </div>
    </main>
  );
}

/** 한 번에 맞힌 카드와 틀린 카드를 두 더미로 쌓는다. 높이가 수에 비례한다. */
export function Piles({ clean, missed }: { clean: number; missed: number }) {
  const most = Math.max(clean, missed, 1);
  const pile = (kind: "clean" | "missed", count: number, label: string) => (
    <div className="pile" data-kind={kind} data-empty={count === 0}>
      <i style={{ "--share": count / most, "--cards": count } as CSSProperties} aria-hidden="true" />
      <p>
        <b>{count}</b>
        <span>{label}</span>
      </p>
    </div>
  );
  return (
    <div className="piles">
      {pile("clean", clean, "한 번에 맞힘")}
      {pile("missed", missed, "틀림")}
    </div>
  );
}

function Flow({ review: { first, longestRun, typicalMs, byType } }: { review: Review }) {
  return (
    <section className="panel" aria-labelledby="flow-title">
      <h2 id="flow-title">어떻게 풀었나요</h2>
      {first.length <= FLOW_MOST && (
        <>
          <ol
            className="flow"
            role="img"
            aria-label={`푼 순서대로 ${first.map(({ correct }) => (correct ? "맞음" : "틀림")).join(", ")}`}
          >
            {first.map(({ word_id, correct }) => (
              <li key={word_id} data-correct={correct} />
            ))}
          </ol>
          <p className="hint">왼쪽이 첫 문제예요. 아래로 내려간 칸이 틀린 문제예요.</p>
        </>
      )}
      <dl className="facts">
        <div>
          <dt>답하는 데 보통</dt>
          <dd>{(typicalMs / 1000).toFixed(1)}초</dd>
        </div>
        <div>
          <dt>가장 길게 이어 맞힘</dt>
          <dd>{longestRun}번</dd>
        </div>
        {byType.map(({ type, right, total }) => (
          <div key={type}>
            <dt>{TYPE_NAMES[type]}</dt>
            <dd>
              {total}개 중 {right}개
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** 이번에 푼 단어가 언제 다시 나오는지. 방금 푼 것까지 계산이 끝난 뒤에만 보인다. */
function Returning({ ids }: { ids: readonly string[] }) {
  const { history, current } = useStudy();
  const today = useToday();
  const days = useMemo(() => nextDays(history, ids), [history, ids]);
  if (!current || !today || days.length === 0) return null;
  const shown = days.slice(0, DAYS_SHOWN);
  const rest = days.slice(DAYS_SHOWN).reduce((sum, { count }) => sum + count, 0);
  return (
    <section aria-labelledby="returning-title">
      <h2 id="returning-title">이때 또 나와요</h2>
      <ul className="lines cells">
        {shown.map(({ day, count }) => {
          const away = daysBetween(today, day);
          return (
            <li key={day}>
              <span>
                <b>{away <= 0 ? "오늘" : away === 1 ? "내일" : `${away}일 뒤`}</b> {dayLabel(day)}
              </span>
              <span>{count}개</span>
            </li>
          );
        })}
        {rest > 0 && (
          <li>
            <span>그 뒤</span>
            <span>{rest}개</span>
          </li>
        )}
      </ul>
    </section>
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
