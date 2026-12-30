"use client";

import Link from "next/link";
import { useMemo } from "react";
import { OfflineStatus, NewVersion } from "@/app/offline";
import { PlanWaiting } from "@/app/plan-summary";
import { useWrongWords } from "@/app/quiz/wrong-note";
import { RecordStatus } from "@/app/records";
import { usePlan, useStudy, useToday } from "@/app/study";
import { DeckSkeleton, TodayDeck, TodayHeader, Week, WeekSkeleton } from "@/app/today-screen";
import { LoadStatus } from "@/app/words/load-status";
import { useWords } from "@/app/words/words-context";
import type { CourseDay } from "@/lib/japanese/calendar";
import { curriculumOf, type Curriculum } from "@/lib/japanese/curriculum";
import { DECK_NAMES } from "@/lib/japanese/rules";
import { CourseStages } from "./course";
import { useJapanese } from "./japanese-context";
import { NoSheet } from "./no-sheet";

/** 커리큘럼에서 지금 어디인지. 자료나 기록을 아직 다 읽지 못했으면 null */
export function useCurriculum(): Curriculum | null {
  const { data } = useWords();
  const { days } = useJapanese();
  const { history, current } = useStudy();
  const today = useToday();
  return useMemo(
    () => (data && today && (current || history.size > 0) ? curriculumOf(data.words, days, history, today) : null),
    [data, days, history, current, today],
  );
}

export function JapaneseToday() {
  const { data, problem } = useWords();
  const { ready } = useJapanese();
  const today = useToday();
  const { plan, state } = usePlan();
  const curriculum = useCurriculum();
  const wrongWords = useWrongWords(data?.words ?? NO_WORDS);
  const waiting = !plan && state !== "unread" && (data !== null || problem === null);
  const now = curriculum?.days.filter(({ day }) => curriculum.now.includes(day)) ?? [];
  return (
    <main className="today">
      <section className="desk">
        <TodayHeader today={today} settings="/ja/settings" />
        <NewVersion />
        <LoadStatus waiting={null} />
        {ready === false && <NoSheet />}
        {data && ready && state === "unread" && <PlanWaiting state={state} />}
        {ready !== false && (plan && curriculum ? (
          <TodayDeck
            plan={plan}
            note={now.length > 0 && <UnitNote days={now} />}
          />
        ) : waiting && <DeckSkeleton />)}
      </section>
      {ready !== false && (
        <div className="page">
          {curriculum && today ? <Course curriculum={curriculum} today={today} /> : waiting && <WeekSkeleton />}
          {plan && today ? <Week today={today} /> : waiting && <WeekSkeleton />}
          <nav aria-label="바로 가기">
            <ul className="lines ways cells">
              <li>
                <Link href="/ja/quiz?scope=wrong" prefetch>
                  <span>오답노트 풀기</span>
                  {plan && <b>{wrongWords.length}개</b>}
                </Link>
              </li>
              {plan && plan.overdue > 0 && (
                <li>
                  <Link href="/ja/stats">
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
      )}
    </main>
  );
}
const NO_WORDS: never[] = [];

/** 커리큘럼의 단계들. 단계마다 기간과 끝나는 날을 바꿀 수 있다. */
function Course({ curriculum: { days }, today }: { curriculum: Curriculum; today: string }) {
  const finished = days.filter(({ seen, words }) => seen === words).length;
  const total = days.reduce((sum, { words }) => sum + words, 0);
  return (
    <section className="panel course" aria-labelledby="course-title">
      <header>
        <h2 id="course-title">{days.length}일 커리큘럼</h2>
        <span>{finished > 0 ? `${finished}일 끝냈어요` : `단어 ${total.toLocaleString("ko-KR")}개`}</span>
      </header>
      <CourseStages today={today} hasMap />
    </section>
  );
}

/** 오늘 새로 보는 날들. `N5 30일차, N4 1일차` */
function UnitNote({ days }: { days: readonly CourseDay[] }) {
  const names = [...Map.groupBy(days, ({ deck }) => deck)]
    .map(([deck, list]) => `${DECK_NAMES[deck]} ${list.map(({ no }) => `${no}일차`).join(", ")}`);
  const topics = [...new Set(days.map(({ topic }) => topic).filter(Boolean))];
  return <p className="unit"><b>{names.join(", ")}</b> {topics.join(", ")}</p>;
}
