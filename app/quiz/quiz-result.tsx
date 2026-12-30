"use client";

import { useEffect, useMemo, useRef } from "react";
import { Fold } from "@/app/fold";
import { useLanguage } from "@/app/language";
import { MoveLink } from "@/app/move-link";
import { FinishLine } from "@/app/ttotto/finish";
import { RecordStatus } from "@/app/records";
import { startLabel } from "@/app/plan-summary";
import { usePlan, useProof, useStudy, useToday } from "@/app/study";
import { countFirstTry, missedWords, type QuestionType, type Session } from "@/lib/quiz/session";
import { reviewOf, type Review } from "@/lib/quiz/review";
import { nextDays } from "@/lib/study/memory";
import type { Plan } from "@/lib/study/today";
import { dayLabel, daysBetween } from "@/lib/time";
import { Score } from "./score";
import { WordName } from "./word-name";

export const TYPE_NAMES: Record<QuestionType, string> = {
  en2ko: "뜻 고르기",
  ko2en: "단어 고르기",
  hear: "듣고 뜻 고르기",
  type: "영어로 쓰기",
  ja_read: "읽기 고르기",
  ja2ko: "뜻 고르기",
  ko2ja: "단어 고르기",
  ja_write: "한자 고르기",
  ja_hear: "듣고 뜻 고르기",
};
/** 이보다 많이 풀면 한 문제가 너무 가늘어져 흐름을 그리지 않는다. */
const FLOW_MOST = 100;
const DAYS_SHOWN = 4;

export function QuizResult({
  session, sessionId, reasons, onRetry, onNew, onStartPlan,
}: {
  session: Session;
  sessionId: string;
  /** 오늘의 추천이면 단어마다 추천한 이유 */
  reasons: ReadonlyMap<string, string> | null;
  onRetry: () => void;
  onNew: () => void;
  /** 오늘 몫의 다음 묶음을 이어서 푼다. */
  onStartPlan: (plan: Plan) => void;
}) {
  const language = useLanguage();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const missed = missedWords(session);
  const again = missedWords(session, session.roundStart).length;
  const review = useMemo(() => reviewOf(session), [session]);
  const clean = countFirstTry(session);
  const { plan, state } = usePlan();
  const proof = useProof();
  const more = reasons && state === "ready" && plan.left > 0 ? plan : null;
  const first = session.answers.filter(({ attempt }) => attempt === 1);
  const fresh = first.filter(({ word_id }) => session.coach.stageOf(word_id) === "new");
  const learned = fresh.filter(({ correct }) => !correct).length;
  const doubted = first.filter(({ word_id }) => proof.doubts.has(word_id)).length;
  const tired = first.filter(({ word_id }) => proof.later.has(word_id)).length;
  const memorized = first.filter(({ word_id }) => proof.memorized.has(word_id)).length;
  return (
    <main className="result">
      <section className="desk">
        <h1 ref={heading} tabIndex={-1}>
          <FinishLine sessionId={sessionId} perfect={session.total >= 5 && clean === session.total} />
        </h1>
        <Score clean={clean} missed={session.total - clean - learned} learned={learned} />
        {memorized + doubted + tired > 0 && (
          <p>
            {first.length}개 중 <b>{memorized}개</b>를 외웠어요.
            {doubted > 0 && ` ${doubted}개는 외웠는지 ${reasons ? "다음 묶음에서" : "오늘의 추천에서"} 다시 물어요.`}
            {tired > 0 && ` ${tired}개는 많이 틀려서 내일 다시 나와요.`}
          </p>
        )}
        {session.round > 1 && (
          <p>
            {again > 0
              ? `다시 풀면서 ${again}개를 또 틀렸어요.`
              : "틀린 단어를 다시 풀어 모두 한 번에 맞혔어요."}
          </p>
        )}
        {reasons && plan && (
          <p>{plan.left === 0 ? "오늘 몫을 모두 외웠어요." : `오늘 몫이 ${plan.left}개 남았어요.`}</p>
        )}
        <div className="actions">
          {more && (
            <button type="button" className="primary" onClick={() => onStartPlan(more)}>
              {startLabel(more)}
            </button>
          )}
          {again > 0 && (
            <button type="button" className={more ? undefined : "primary"} onClick={onRetry}>
              틀린 것만 다시
            </button>
          )}
          {reasons ? (
            <MoveLink className={again > 0 || more ? "button" : "button primary"} href={language === "ja" ? "/ja" : "/"} move="dismiss">
              오늘 화면 보기
            </MoveLink>
          ) : (
            <button type="button" className={again > 0 ? undefined : "primary"} onClick={onNew}>
              범위 다시 고르기
            </button>
          )}
        </div>
      </section>
      <div className="page">
        <RecordStatus />
        <Flow review={review} fresh={fresh.length} known={fresh.filter(({ grade }) => grade === 4).length} />
        <Returning ids={review.first.map(({ word_id }) => word_id)} />
        {missed.length > 0 && (
          <section aria-labelledby="missed-title">
            <h2 id="missed-title">틀린 단어 {missed.length}개</h2>
            <ul className="word-rows cells">
              {missed.map(({ word, count }) => (
                <li key={word.word_id}>
                  <WordName word={word} />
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
                    <WordName word={word} />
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

function Flow({
  review: { first, longestRun, typicalMs, byType }, fresh, known,
}: {
  review: Review;
  /** 처음 본 단어의 수와, 그중 보자마자 맞혀서 이미 아는 것으로 본 수 */
  fresh: number;
  known: number;
}) {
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
        {fresh > 0 && (
          <div>
            <dt>처음 본 단어</dt>
            <dd>{known > 0 ? `${fresh}개 중 ${known}개는 이미 앎` : `${fresh}개`}</dd>
          </div>
        )}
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
