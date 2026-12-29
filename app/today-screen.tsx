"use client";

import Link from "next/link";
import { useMemo } from "react";
import { countByDay, streakOf } from "@/lib/study/stats";
import { dayLabel } from "@/lib/time";
import { OfflineStatus } from "./offline";
import { PlanSummary, PlanWaiting } from "./plan-summary";
import { RecordStatus } from "./records";
import { SignOutButton } from "./sign-out-button";
import { usePlan, useStudy, useToday } from "./study";
import { LoadStatus } from "./words/load-status";
import { useWords } from "./words/words-context";

export function TodayScreen() {
  const { data } = useWords();
  const { history } = useStudy();
  const today = useToday();
  const { plan, ready } = usePlan();
  const streak = useMemo(() => (today ? streakOf(countByDay(history), today) : 0), [history, today]);
  return (
    <main className="page today">
      <header className="page-title">
        <h1>오늘</h1>
        {today && <p>{dayLabel(today)}</p>}
      </header>
      <LoadStatus />
      {data && <PlanWaiting />}
      {ready && (
        <>
          <PlanSummary plan={plan} />
          {plan.picks.length > 0 && (
            <Link className="button primary start" href="/quiz?scope=today&start=1">
              {plan.left === 0 ? "더 풀기" : plan.done > 0 ? "이어서 풀기" : "시작하기"}
            </Link>
          )}
          <dl className="figures">
            <div>
              <dt>밀린 복습</dt>
              <dd>{plan.overdue}개</dd>
            </div>
            <div className={streak > 0 ? "streak" : undefined}>
              <dt>연속 학습일</dt>
              <dd>{streak}일</dd>
            </div>
          </dl>
        </>
      )}
      <nav className="actions" aria-label="바로 가기">
        <Link className="button" href="/quiz?scope=wrong">
          오답노트 풀기
        </Link>
        <Link className="button" href="/settings">
          설정
        </Link>
      </nav>
      <RecordStatus onlyLeft />
      <OfflineStatus />
      <SignOutButton />
    </main>
  );
}
