"use client";

import Link from "next/link";
import { useMemo, type CSSProperties } from "react";
import { OfflineStatus, NewVersion } from "@/app/offline";
import { PlanWaiting } from "@/app/plan-summary";
import { useWrongWords } from "@/app/quiz/wrong-note";
import { RecordStatus } from "@/app/records";
import { usePlan, useSettings, useStudy, useToday } from "@/app/study";
import { DeckSkeleton, TodayDeck, TodayHeader, Week, WeekSkeleton } from "@/app/today-screen";
import { LoadStatus } from "@/app/words/load-status";
import { useWords } from "@/app/words/words-context";
import { curriculumOf, type Curriculum } from "@/lib/japanese/curriculum";
import { COURSE_DAYS } from "@/lib/japanese/rules";
import { dayLabel } from "@/lib/time";
import { useJapanese } from "./japanese-context";
import { NoSheet } from "./no-sheet";

/** 커리큘럼에서 지금 어디인지. 자료나 기록을 아직 다 읽지 못했으면 null */
export function useCurriculum(): Curriculum | null {
  const { data } = useWords();
  const { kanji } = useJapanese();
  const { history, current } = useStudy();
  const { settings } = useSettings();
  const today = useToday();
  return useMemo(
    () => (data && today && (current || history.size > 0)
      ? curriculumOf(data.words, kanji, history, today, settings.japanesePace)
      : null),
    [data, kanji, history, current, today, settings.japanesePace],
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
            note={now.length > 0 && (
              <p className="unit">
                <b>{now.map(({ day }) => `${day}일차`).join(", ")}</b> {now.map(({ topic }) => topic).join(", ")}
              </p>
            )}
          />
        ) : waiting && <DeckSkeleton />)}
      </section>
      {ready !== false && (
        <div className="page">
          {curriculum ? <Course curriculum={curriculum} /> : waiting && <WeekSkeleton />}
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

/** 30일의 지도. JLPT 급수가 바뀌는 자리에서 줄을 나눈다. 누르면 그날의 한자를 본다. */
function Course({ curriculum: { days, now, lastDay } }: { curriculum: Curriculum }) {
  const levels = [...Map.groupBy(days, ({ level }) => level)];
  const finished = days.filter(({ seen, words }) => seen === words).length;
  return (
    <section className="panel course" aria-labelledby="course-title">
      <header>
        <h2 id="course-title">{COURSE_DAYS}일 커리큘럼</h2>
        <span>
          {finished > 0
            ? `${days.length}일 중 ${finished}일 끝냈어요`
            : `한자 ${days.reduce((sum, { kanji }) => sum + kanji, 0).toLocaleString("ko-KR")}개`}
        </span>
      </header>
      {levels.map(([level, list]) => (
        <div key={level} className="course-level">
          <h3>{level}</h3>
          <ol>
            {list.map(({ day, topic, seen, words }) => (
              <li key={day}>
                <Link
                  href={`/ja/words?day=${day}`}
                  data-state={seen === words ? "done" : now.includes(day) ? "now" : seen > 0 ? "some" : "later"}
                  aria-current={now.includes(day) ? "step" : undefined}
                  aria-label={`${day}일차 ${topic}, 단어 ${words}개 중 ${seen}개 봄`}
                  style={{ "--length": seen / words } as CSSProperties}
                >
                  {day}
                </Link>
              </li>
            ))}
          </ol>
        </div>
      ))}
      <p className="hint">
        {lastDay ? `이대로 하면 새 단어는 ${dayLabel(lastDay)}에 끝나요. 하루 쉬면 하루 밀려요.` : "새 단어를 모두 봤어요. 이제 복습만 나와요."}
      </p>
    </section>
  );
}
