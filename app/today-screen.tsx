"use client";

import Link from "next/link";
import { useMemo, type CSSProperties, type ReactNode } from "react";
import { HEARD_GOAL } from "@/lib/listening/heard";
import { NO_HISTORY } from "@/lib/study/history";
import { countByDay, depthOf, recentDays, streakOf } from "@/lib/study/stats";
import { summarize, type Plan } from "@/lib/study/today";
import { dayLabel, weekdayOf } from "@/lib/time";
import { NewVersion, OfflineStatus } from "./offline";
import { PLACES, SETTINGS_ICON } from "./places";
import { minutesOf, PaceNotice, PlanWaiting, startLabel } from "./plan-summary";
import { usePractice } from "./practice";
import { usePracticePlan } from "./practice-plan";
import { useWrongWords } from "./quiz/wrong-note";
import { RecordStatus } from "./records";
import { Ring } from "./ring";
import { usePlan, useStudy, useToday } from "./study";
import { LoadStatus } from "./words/load-status";
import { useWords } from "./words/words-context";

export function TodayScreen() {
  const { data } = useWords();
  const today = useToday();
  const { plan, state } = usePlan();
  const wrongWords = useWrongWords(data?.words ?? NO_WORDS);
  return (
    <main className="today">
      <section className="desk">
        <header>
          <div>
            {today && <p>{dayLabel(today)}</p>}
            <h1>오늘</h1>
          </div>
          <Link className="button round-button" href="/settings" aria-label="설정" prefetch>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={SETTINGS_ICON} />
            </svg>
          </Link>
        </header>
        <NewVersion />
        <LoadStatus />
        {data && <PlanWaiting state={state} />}
        {plan && <TodayDeck plan={plan} />}
      </section>
      <div className="page">
        <nav aria-label="다른 공부">
          <PracticeTile />
          <ListenTile today={today} />
        </nav>
        {plan && today && <Week today={today} />}
        <nav aria-label="바로 가기">
          <ul className="lines ways cells">
            <li>
              <Link href="/quiz?scope=wrong" prefetch>
                <span>오답노트 풀기</span>
                {plan && <b>{wrongWords.length}개</b>}
              </Link>
            </li>
            {plan && plan.overdue > 0 && (
              <li>
                <Link href="/stats">
                  <span>복습일이 된 단어</span>
                  <b>{plan.overdue}개</b>
                </Link>
              </li>
            )}
          </ul>
        </nav>
        <RecordStatus onlyLeft />
        <OfflineStatus onlyProblem />
      </div>
    </main>
  );
}
const NO_WORDS: never[] = [];

/** 오늘 몫의 카드 묶음. 답을 미리 알려 주지 않게 단어는 보여 주지 않고 수만 보인다. */
function TodayDeck({ plan }: { plan: Plan }) {
  const { goal, done, left, waiting, picks } = plan;
  const finished = left === 0;
  return (
    <div className="deck">
      {[1, 2].slice(0, Math.max(0, picks.length - 1)).map((depth) => (
        <i key={depth} className="edge" style={{ "--depth": depth } as CSSProperties} />
      ))}
      <div className="card">
        <div className="face" data-finished={finished}>
          {finished ? (
            <>
              <h2>오늘 몫을 마쳤어요</h2>
              <p>오늘 단어 {done}개를 봤어요.</p>
            </>
          ) : (
            <>
              <Ring value={done / goal}>
                <h2>남은 단어</h2>
                <strong>{left}</strong>
              </Ring>
              <p>
                {done > 0 && `${goal}개 중 ${done}개를 봤어요. `}약 {minutesOf(left)}분 {done > 0 ? "남았어요." : "걸려요."}
              </p>
            </>
          )}
          {picks.length === 0 ? (
            <p>지금 낼 단어가 없어요. 설정에서 책을 더 고르면 새 단어가 나와요.</p>
          ) : (
            <>
              <ul className="kinds" aria-label={finished ? "더 풀면 나올 단어" : "오늘 남은 단어"}>
                {summarize(waiting).map(({ kind, label, count }) => (
                  <li key={kind}>
                    <span>{label}</span> <b>{count}</b>
                  </li>
                ))}
              </ul>
              <PaceNotice plan={plan} />
              <Link className="button primary start" href="/quiz?scope=today&start=1" prefetch>
                {startLabel(plan)}
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Tile({ href, children }: { href: string; children: ReactNode }) {
  const { label, icon } = PLACES.find((place) => place.href === href)!;
  return (
    <Link className="tile" href={href} prefetch>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={icon} />
      </svg>
      <b>{label}</b>
      {children}
    </Link>
  );
}

/** 실전 문제로 간다. 오늘 풀 수를 함께 적는다. */
function PracticeTile() {
  const { plan } = usePracticePlan();
  const total = plan ? plan.done + plan.left : 0;
  return (
    <Tile href="/quiz/practice">
      <span>
        {!plan
          ? "\u00a0"
          : plan.left > 0
            ? `${plan.day ? `Day ${plan.day}, ` : ""}${plan.left}문제 남음`
            : plan.done > 0 ? "오늘 몫을 마쳤어요" : "오늘은 없어요"}
      </span>
      {plan && total > 0 && (
        <span className="progress" aria-hidden="true">
          <i style={{ "--length": plan.done / total } as CSSProperties} />
        </span>
      )}
    </Tile>
  );
}

/** 듣기로 간다. 오늘 푼 수를 하루 몫과 견준다. */
function ListenTile({ today }: { today: string | null }) {
  const { listened, heard } = usePractice();
  const count = useMemo(
    () => (today && countByDay(NO_HISTORY, listened, heard).get(today)?.count) || 0,
    [listened, heard, today],
  );
  return (
    <Tile href="/listen">
      <span>{count >= HEARD_GOAL ? "오늘 몫을 마쳤어요" : `${HEARD_GOAL - count}문제 남음`}</span>
      <span className="progress" aria-hidden="true">
        <i style={{ "--length": Math.min(1, count / HEARD_GOAL) } as CSSProperties} />
      </span>
    </Tile>
  );
}

function Week({ today }: { today: string }) {
  const { history } = useStudy();
  const { history: practice, listened, heard } = usePractice();
  const days = useMemo(() => countByDay(history, practice, listened, heard), [history, practice, listened, heard]);
  const streak = streakOf(days, today);
  return (
    <section className="panel" aria-labelledby="week-title">
      <h2 id="week-title">
        {streak > 0 ? `${streak}일째 이어서 공부하고 있어요` : "오늘 풀면 1일째가 돼요"}
      </h2>
      <ol className="week">
        {recentDays(days, today, 7)
          .reverse()
          .map(({ day, count }) => (
            <li key={day} data-depth={depthOf(count)} data-today={day === today}>
              <span aria-hidden="true">{day === today ? "오늘" : weekdayOf(day)}</span>
              <b aria-hidden="true">{count || ""}</b>
              <span className="hidden">
                {dayLabel(day)} {count > 0 ? `${count}문제` : "쉬었어요"}
              </span>
            </li>
          ))}
      </ol>
    </section>
  );
}
