"use client";

import { useState } from "react";
import { PlanSummary, PlanWaiting } from "@/app/plan-summary";
import { usePlan } from "@/app/study";
import { COUNTS, parseSetup, wordsInRange, type Setup } from "@/lib/quiz/setup";
import type { Plan } from "@/lib/study/today";
import type { Book, Word } from "@/lib/words/rules";
import { BOOK_NAMES, BOOKS, booksIn, hasDayTopic, type Topics } from "@/lib/words/view";
import { canVibrate, readSetupText, setSound, setVibration, soundOn, vibrationOn } from "./device";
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
  const days = [...topics].sort(([a], [b]) => a - b);
  const [setup, setSetup] = useState(() =>
    parseSetup(readSetupText(), days.map(([day]) => day)),
  );
  const [vibrate, setVibrate] = useState(vibrationOn);
  const [sound, setSoundState] = useState(soundOn);
  const available = booksIn(words);
  const wrongWords = useWrongWords(words);
  const { plan } = usePlan();
  const inNote = scope === "wrong";
  const chosen = inNote ? wrongWords.map(({ word }) => word) : wordsInRange(words, setup);
  const questions = setup.count > 0 ? Math.min(setup.count, chosen.length) : chosen.length;
  const usesDays = setup.books.some((book) => book !== "D");
  const showTopics = setup.books.some(hasDayTopic);

  const toggle = (book: Book) =>
    setSetup((before) => ({
      ...before,
      books: BOOKS.filter((each) => before.books.includes(each) !== (each === book)),
    }));

  const daySelect = (label: string, value: number, change: (day: number) => Partial<Setup>) => (
    <label className="labeled">
      {label}
      <select
        value={value}
        disabled={!usesDays}
        onChange={(event) =>
          setSetup((before) => ({ ...before, ...change(Number(event.target.value)) }))
        }
      >
        {days.map(([day, topic]) => (
          <option key={day} value={day}>
            Day {day} {showTopics && topic}
          </option>
        ))}
      </select>
    </label>
  );

  const effects = (
    <div className="switches">
      <label className="switch">
        <input
          type="checkbox"
          checked={sound}
          onChange={(event) => {
            setSoundState(event.target.checked);
            setSound(event.target.checked);
          }}
        />
        효과음
      </label>
      {canVibrate() && (
        <label className="switch">
          <input
            type="checkbox"
            checked={vibrate}
            onChange={(event) => {
              setVibrate(event.target.checked);
              setVibration(event.target.checked);
            }}
          />
          틀리면 진동
        </label>
      )}
    </div>
  );

  return (
    <form
      className="setup"
      onSubmit={(event) => {
        event.preventDefault();
        if (scope === "today") {
          if (plan && plan.picks.length > 0) onStartPlan(plan);
        } else if (questions > 0) onStart(setup, chosen);
      }}
    >
      <fieldset className="choice">
        <legend>범위</legend>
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
                  ? "Day 범위"
                  : `오답노트 ${number.format(wrongWords.length)}`}
            </label>
          ))}
        </div>
      </fieldset>
      {scope === "today" ? (
        <>
          <PlanWaiting />
          {plan && <PlanSummary plan={plan} />}
          {effects}
          <button type="submit" className="primary start" disabled={!plan || plan.picks.length === 0}>
            {plan?.left === 0 ? "더 풀기" : "시작하기"}
          </button>
        </>
      ) : inNote ? (
        <WrongNote items={wrongWords} onLeave={() => onScope("range")} />
      ) : (
        <>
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
                      {BOOK_NAMES[book]}
                </label>
              ))}
            </div>
          </fieldset>
          {days.length > 0 && (
            <div className="day-range">
              {daySelect("처음 Day", setup.from, (from) => ({ from, to: Math.max(from, setup.to) }))}
              {daySelect("마지막 Day", setup.to, (to) => ({ to, from: Math.min(to, setup.from) }))}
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
          {effects}
          <p role="status" className="range-count">
            {chosen.length === 0
              ? "고른 범위에 단어가 없어요."
              : `${inNote ? "오답노트" : "단어"} ${number.format(chosen.length)}개 중 ${number.format(questions)}문제를 내요.`}
          </p>
          <button type="submit" className="primary start" disabled={questions === 0}>
            시작하기
          </button>
        </>
      )}
    </form>
  );
}
