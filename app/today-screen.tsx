"use client";

import Link from "next/link";
import { useEffect, useMemo, type CSSProperties, type ReactNode } from "react";
import { HEARD_GOAL } from "@/lib/listening/heard";
import { NO_HISTORY } from "@/lib/study/history";
import { countByDay, depthOf, recentDays, streakOf } from "@/lib/study/stats";
import { summarize, type Plan } from "@/lib/study/today";
import { dayLabel, weekdayOf } from "@/lib/time";
import { NewVersion, OfflineStatus } from "./offline";
import { PLACES, SETTINGS_ICON } from "./places";
import { LanguageSwitch, useLanguage } from "./language";
import { memorizedText, minutesOf, NothingLeft, PaceNotice, PlanWaiting, startLabel } from "./plan-summary";
import { MoveLink } from "./move-link";
import { dayOf } from "@/lib/practice/rules";
import { usePractice } from "./practice";
import { usePracticePlan } from "./practice-plan";
import { useWrongWords } from "./quiz/wrong-note";
import { RecordStatus } from "./records";
import { Ring } from "./ring";
import { Bone, Skeleton } from "./skeleton";
import { usePlan, useStudy, useToday } from "./study";
import { Tto } from "./ttotto/line";
import type { Cue } from "./ttotto/logic";
import { LoadStatus } from "./words/load-status";
import { useWords } from "./words/words-context";

export function TodayScreen() {
  const { data, problem } = useWords();
  const today = useToday();
  const { plan, state } = usePlan();
  const wrongWords = useWrongWords(data?.words ?? NO_WORDS);
  const waiting = !plan && state !== "unread" && (data !== null || problem === null);
  useBadge(plan?.left ?? null);
  return (
    <main className="today">
      <section className="desk">
        <TodayHeader today={today} settings="/settings" />
        <NewVersion />
        <LoadStatus waiting={null} />
        {data && state === "unread" && <PlanWaiting state={state} />}
        {plan ? <TodayDeck plan={plan} /> : waiting && <DeckSkeleton />}
      </section>
      <div className="page">
        <nav aria-label="다른 공부">
          <PracticeTile />
          <ListenTile today={today} />
        </nav>
        {plan && today ? <Week today={today} /> : waiting && <WeekSkeleton />}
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

/** 언어를 바꾸는 띠와 날짜, 설정으로 가는 단추 */
export function TodayHeader({ today, settings }: { today: string | null; settings: string }) {
  return (
    <>
      <LanguageSwitch className="narrow-only" />
      <header>
        <div>
          {/* 날짜는 기기의 시각으로 정한다. 알기 전에도 한 줄을 비워 둬야 제목이 내려가지 않는다. */}
          <p>{today ? dayLabel(today) : "\u00a0"}</p>
          <h1>오늘</h1>
        </div>
        <MoveLink className="button round-button" href={settings} aria-label="설정" prefetch>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d={SETTINGS_ICON} />
          </svg>
        </MoveLink>
      </header>
    </>
  );
}

const NO_WORDS: never[] = [];
const DONE: Cue = { image: "today_done", show: true };

/** 남은 단어 수를 앱 아이콘에 적는다. 할 수 있는 기기(설치한 Windows 앱)에서만 된다. */
function useBadge(left: number | null) {
  useEffect(() => {
    if (left === null || !("setAppBadge" in navigator)) return;
    void (left > 0 ? navigator.setAppBadge(left) : navigator.clearAppBadge()).catch(() => undefined);
  }, [left]);
}

export function DeckSkeleton() {
  return (
    <Skeleton label="오늘 볼 단어를 준비하는 중이에요">
      <div className="deck">
        <div className="card">
          <div className="face">
            <Bone width={11.5} height={11.5} round />
            <Bone width={13} height={1.5} />
            <Bone width={15} height={3.0625} />
            <Bone height={3.5} />
          </div>
        </div>
      </div>
    </Skeleton>
  );
}

export function WeekSkeleton() {
  return (
    <Skeleton label="이번 주 기록을 준비하는 중이에요">
      <div className="panel">
        <Bone width={12} height={1.5} />
        <Bone height={4.25} />
      </div>
    </Skeleton>
  );
}

/** 오늘 몫의 카드 묶음. 답을 미리 알려 주지 않게 단어는 보여 주지 않고 수만 보인다. */
export function TodayDeck({ plan, note }: { plan: Plan; note?: ReactNode }) {
  const { goal, done, left, waiting, picks } = plan;
  const language = useLanguage();
  const finished = left === 0;
  return (
    <div className="deck">
      {[1, 2].slice(0, Math.max(0, picks.length - 1)).map((depth) => (
        <i key={depth} className="edge" style={{ "--depth": depth } as CSSProperties} />
      ))}
      <div className="card">
        <div className="face" data-finished={finished}>
          {note}
          {finished ? (
            <>
              <h2>
                <Tto cue={done > 0 ? DONE : null} slot="hero" fallback="오늘 몫을 마쳤어요" />
              </h2>
              <p>{memorizedText(plan)}</p>
            </>
          ) : (
            <>
              <Ring value={done / goal} name={language}>
                <h2>남은 단어</h2>
                <strong>{left}</strong>
              </Ring>
              <p>
                {done > 0 && `${goal}개 중 ${done}개를 외웠어요. `}약 {minutesOf(plan, language)}분 {done > 0 ? "남았어요." : "걸려요."}
              </p>
            </>
          )}
          {picks.length === 0 ? (
            <NothingLeft />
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
              <MoveLink
                className="button primary start" move="present" until=".round" prefetch
                href={language === "ja" ? "/ja/quiz?scope=today&start=1" : "/quiz?scope=today&start=1"}
              >
                {startLabel(plan)}
              </MoveLink>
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
            ? `${plan.next ? `${dayOf(plan.next)}, ` : ""}${plan.left}문제 남음`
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

export function Week({ today }: { today: string }) {
  const { history } = useStudy();
  const { history: practice, listened, heard } = usePractice();
  const isJapanese = useLanguage() === "ja";
  // 실전 문제와 듣기는 영어를 공부한 것이다.
  const days = useMemo(
    () => (isJapanese ? countByDay(history) : countByDay(history, practice, listened, heard)),
    [history, practice, listened, heard, isJapanese],
  );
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
