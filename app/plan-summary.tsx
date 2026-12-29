"use client";

import type { CSSProperties } from "react";
import { summarize, type Plan } from "@/lib/study/today";
import { useRecords } from "./records";
import { usePlan } from "./study";

/** 오늘 몫과 까닭. 답을 미리 알려 주지 않게 단어는 보여 주지 않고 수만 보인다. */
export function PlanSummary({ plan }: { plan: Plan }) {
  const { goal, done, left, picks, reviewsOnly } = plan;
  const finished = left === 0;
  return (
    <div className="plan">
      <h2>{finished ? "오늘 몫을 마쳤어요" : <>오늘 남은 단어 <strong>{left}개</strong></>}</h2>
      {done > 0 && (
        <p>{finished ? `추천 단어 ${done}개를 풀었어요.` : `오늘 ${goal}개 중 ${done}개를 풀었어요.`}</p>
      )}
      {done > 0 && !finished && (
        <div className="progress" aria-hidden="true">
          <i style={{ "--length": done / goal } as CSSProperties} />
        </div>
      )}
      {picks.length === 0 ? (
        <p>지금 낼 단어가 없어요. 설정에서 책을 더 고르면 새 단어가 나와요.</p>
      ) : (
        <>
          <p>
            {finished
              ? `더 풀면 ${picks.length}개를 내요.`
              : picks.length < left
                ? `지금은 ${picks.length}개까지 낼 수 있어요.`
                : "이런 단어를 골랐어요."}
          </p>
          <ul>
            {summarize(picks).map(({ kind, label, count }) => (
              <li key={kind}>
                <span>{label}</span> <b>{count}개</b>
              </li>
            ))}
          </ul>
        </>
      )}
      {reviewsOnly && (
        <p className="plan-notice">
          <b>밀린 복습부터 봅니다.</b> 밀린 복습이 100개 이하로 줄면 새 단어를 다시 내요.
        </p>
      )}
    </div>
  );
}

/** 추천을 아직 만들 수 없을 때 */
export function PlanWaiting() {
  const plan = usePlan();
  const { recorder } = useRecords();
  if (plan.ready) return null;
  return plan.why === "loading" ? (
    <p className="status" role="status">
      오늘의 추천을 준비하는 중이에요…
    </p>
  ) : (
    <div className="plan">
      <h2>아직 기록을 읽지 못했어요</h2>
      <p>시트의 기록을 한 번 읽어야 오늘의 추천을 만들 수 있어요.</p>
      <button type="button" onClick={() => void recorder?.sync()}>
        다시 읽기
      </button>
    </div>
  );
}
