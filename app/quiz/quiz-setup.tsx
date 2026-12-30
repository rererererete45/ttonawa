"use client";

import { useEffect, useState } from "react";
import { DayOptions } from "@/app/ja/day-options";
import { useLanguage } from "@/app/language";
import { PlanSummary, PlanWaiting, startLabel } from "@/app/plan-summary";
import { usePlan, useStudy } from "@/app/study";
import { COUNTS, DEFAULT_SETUP, JAPANESE_SETUP, parseSetup, wordsInRange, type Setup } from "@/lib/quiz/setup";
import type { Plan } from "@/lib/study/today";
import type { Book, Word } from "@/lib/words/rules";
import { bookName, booksIn, daysOf, hasDayTopic, toggleBook, type Topics } from "@/lib/words/view";
import { readSetupText } from "./device";
import { useWrongWords, WrongNote } from "./wrong-note";

export type QuizScope = "today" | "range" | "wrong";

const number = new Intl.NumberFormat("ko-KR");

/** 단어를 받은 뒤에 브라우저에서만 그린다. */
export function QuizSetup({
  words, topics, scope, onScope, onStart, onStartPlan,
}: {
  words: readonly Word[];
  topics: Topics;
  scope: QuizScope;
  onScope: (scope: QuizScope) => void;
  onStart: (setup: Setup, chosen: readonly Word[]) => void;
  /** 오늘의 추천을 시작한다. */
  onStartPlan: (plan: Plan) => void;
}) {
  const language = useLanguage();
  const isJapanese = language === "ja";
  const unit = isJapanese ? "일차" : "Day";
  const days = isJapanese ? [...topics].sort(([a], [b]) => a - b) : daysOf(words, topics);
  const [setup, setSetup] = useState(() => {
    const kept = parseSetup(readSetupText(language), days.map(([day]) => day), isJapanese ? JAPANESE_SETUP : DEFAULT_SETUP);
    // 한자 화면에서 그날의 시험을 보러 왔다.
    const asked = Number(new URLSearchParams(window.location.search).get("day"));
    return topics.has(asked) ? { ...kept, from: asked, to: asked, count: 0 } : kept;
  });
  const available = booksIn(words);
  const wrongWords = useWrongWords(words);
  const { plan, state } = usePlan();
  // 오늘 화면의 `시작하기`로 왔으면 준비되는 대로 한 번 시작한다.
  useEffect(() => {
    if (state !== "ready") return;
    const timer = setTimeout(() => {
      if (!new URLSearchParams(window.location.search).has("start")) return;
      // 새로 고치거나 돌아왔을 때 또 시작하지 않게 한다.
      window.history.replaceState(null, "", `${window.location.pathname}?scope=today`);
      if (plan.picks.length > 0) onStartPlan(plan);
    }, 0);
    return () => clearTimeout(timer);
  }, [plan, state, onStartPlan]);
  const inNote = scope === "wrong";
  const chosen = inNote ? wrongWords.map(({ word }) => word) : wordsInRange(words, setup);
  const { history } = useStudy();
  const unseen = chosen.filter(({ word_id }) => !history.has(word_id)).length;
  const questions = setup.count > 0 ? Math.min(setup.count, chosen.length) : chosen.length;
  const usesDays = setup.books.some((book) => book !== "D");
  const showTopics = setup.books.some(hasDayTopic);

  const toggle = (book: Book) =>
    setSetup((before) => ({
      ...before,
      books: toggleBook(before.books, book),
    }));

  const daySelect = (label: string, value: number, change: (day: number) => Partial<Setup>) => (
    <label className="cell menu">
      <span>{label}</span>
      <select
        value={value}
        disabled={!usesDays}
        onChange={(event) =>
          setSetup((before) => ({ ...before, ...change(Number(event.target.value)) }))
        }
      >
        {isJapanese ? <DayOptions days={days} /> : days.map(([day, topic]) => (
          <option key={day} value={day}>
            Day {day} {showTopics && topic}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <form
      className="setup"
      onSubmit={(event) => {
        event.preventDefault();
        if (scope === "today") {
          if (state === "ready" && plan.picks.length > 0) onStartPlan(plan);
        } else if (questions > 0) onStart(setup, chosen);
      }}
    >
      <fieldset className="choice">
        <legend className="hidden">범위</legend>
        <div className="picks">
          {(["today", "range", "wrong"] as const).map((each) => (
            <label key={each}>
              <input
                type="radio"
                name="scope"
                className="hidden"
                checked={scope === each}
                onChange={() => onScope(each)}
              />
              {each === "today"
                ? "오늘의 추천"
                : each === "range"
                  ? `${unit} 범위`
                  : `오답노트 ${number.format(wrongWords.length)}`}
            </label>
          ))}
        </div>
      </fieldset>
      {scope === "today" ? (
        <>
          <PlanWaiting state={state} />
          {plan && <PlanSummary plan={plan} />}
          <button type="submit" className="primary start" disabled={state !== "ready" || plan.picks.length === 0}>
            {state === "checking" ? "다른 기기의 기록을 확인하는 중…" : plan ? startLabel(plan) : "시작하기"}
          </button>
        </>
      ) : inNote ? (
        <WrongNote items={wrongWords} onLeave={() => onScope("range")} />
      ) : (
        <>
          {!isJapanese && (
            <fieldset className="choice">
              <legend>책</legend>
              <div className="picks many">
                {available.map((book) => (
                  <label key={book}>
                    <input
                      type="checkbox"
                      className="hidden"
                      checked={setup.books.includes(book)}
                      onChange={() => toggle(book)}
                    />
                    {bookName(book)}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {days.length > 0 && (
            <div className="cells">
              {daySelect(`처음 ${unit}`, setup.from, (from) => ({ from, to: Math.max(from, setup.to) }))}
              {daySelect(`마지막 ${unit}`, setup.to, (to) => ({ to, from: Math.min(to, setup.from) }))}
            </div>
          )}
        </>
      )}
      {scope !== "today" && !(inNote && wrongWords.length === 0) && (
        <>
          <fieldset className="choice">
            <legend>문제 수</legend>
            <div className="picks">
              {COUNTS.map((count) => (
                <label key={count}>
                  <input
                    type="radio"
                    name="count"
                    className="hidden"
                    checked={setup.count === count}
                    onChange={() => setSetup((before) => ({ ...before, count }))}
                  />
                  {count || "전체"}
                </label>
              ))}
            </div>
          </fieldset>
          <p role="status" className="range-count">
            {chosen.length === 0
              ? "고른 범위에 단어가 없어요."
              : inNote
                ? `오답노트 ${number.format(chosen.length)}개 중 ${number.format(questions)}문제를 내요.`
                : `${number.format(chosen.length)}개 중 ${number.format(questions)}개를 내요. ${
                    unseen > 0 ? `안 본 단어 ${number.format(unseen)}개가 먼저예요.` : "복습할 단어가 먼저예요."}`}
          </p>
          <button type="submit" className="primary start" disabled={questions === 0}>
            시작하기
          </button>
        </>
      )}
    </form>
  );
}
