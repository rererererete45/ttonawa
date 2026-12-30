"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useLeaveGuard } from "@/app/leave-guard";
import { RecordStatus } from "@/app/records";
import { practiceCue } from "@/app/ttotto/logic";
import { useWords } from "@/app/words/words-context";
import { createWordFinder } from "@/lib/practice/link";
import { GOAL_SECONDS, RETRY_DAYS } from "@/lib/practice/config";
import type { PracticePick } from "@/lib/practice/plan";
import { KIND_NAMES, LETTERS, partOf, passageOf, type Question } from "@/lib/practice/rules";
import {
  answer, goOn, indexOf, isKnown, markCause, markGuessed, type PracticeAnswer, type PracticeSession,
} from "@/lib/practice/session";
import { createStopwatch } from "@/lib/quiz/stopwatch";
import { vibrateWrong } from "../device";
import { Mark } from "../mark";
import { playRight, playWrong } from "../sound";
import { Explanation } from "./explanation";
import { QuestionText } from "./question-text";

/** 화면이 바뀐 직후의 입력은 앞 화면을 두 번 누른 것으로 보고 받지 않는다. */
const SETTLE_MS = 300;
const EDGES = 3;
/** 이보다 긴 글은 작게 적는다. */
const LONG_TEXT = 200;

const LEAVE = {
  title: "실전 문제를 끝낼까요?",
  text: "지금까지 푼 답은 기록에 남아요. 남은 문제는 다음에 다시 나와요.",
  stay: "계속 풀기",
  go: "끝내기",
};

/** 마지막부터 거슬러 이어서 알고 맞힌 수 */
function runOf(answers: readonly PracticeAnswer[]): number {
  const miss = answers.findLastIndex((each) => !isKnown(each));
  return answers.length - 1 - miss;
}

export function PracticeRound({
  session, onChange, onAnswer, onGuess, onCause, onQuit,
}: {
  session: PracticeSession;
  onChange: (session: PracticeSession) => void;
  /** 답 하나가 정해질 때마다 한 번 */
  onAnswer: (answer: PracticeAnswer, question: Question) => void;
  /** 방금 맞힌 답을 찍었다고 했을 때 한 번 */
  onGuess: (answer: PracticeAnswer, question: Question) => void;
  /** 틀리거나 찍은 까닭을 골랐을 때 */
  onCause: (answer: PracticeAnswer, question: Question) => void;
  onQuit: () => void;
}) {
  const { data } = useWords();
  const find = useMemo(() => createWordFinder(data?.words ?? []), [data]);
  const { dialog, leave } = useLeaveGuard(true, LEAVE, onQuit);
  const [watch] = useState(() => createStopwatch(() => performance.now()));
  /** 화면이 다시 그려지기 전에 또 눌러도 한 번만 받도록 최신 상태를 따로 둔다. */
  const latest = useRef(session);
  const changedAt = useRef(0);
  const screen = useRef<HTMLElement>(null);

  const index = indexOf(session);
  const pick = session.picks[index];
  const { question } = pick;
  const result = session.phase === "answered" ? session.answers[index] : null;
  const isSamePassage = index > 0 && passageOf(question) !== null && passageOf(question) === passageOf(session.picks[index - 1].question);

  // 같은 유형을 여러 번 틀려도 푸는 순서는 처음에만 펼친다.
  const isFirstMiss = !session.answers.slice(0, index).some(
    (each, at) => !isKnown(each) && session.picks[at].question.kind === question.kind);

  const press = useCallback(
    (step: (current: PracticeSession) => PracticeSession) => {
      if (performance.now() - changedAt.current < SETTLE_MS) return;
      const before = latest.current;
      const after = step(before);
      if (after === before) return;
      latest.current = after;
      changedAt.current = performance.now();
      if (after.answers.length > before.answers.length) {
        const last = after.answers.at(-1)!;
        onAnswer(last, before.picks[before.answers.length].question);
        if (last.correct) playRight(runOf(after.answers));
        else {
          vibrateWrong();
          playWrong();
        }
      } else if (after.answers !== before.answers) {
        const [last, asked] = [after.answers.at(-1)!, before.picks[indexOf(before)].question];
        if (last.cause !== before.answers.at(-1)!.cause) onCause(last, asked);
        else onGuess(last, asked);
      }
      onChange(after);
    },
    [onChange, onAnswer, onGuess, onCause],
  );

  useEffect(() => {
    changedAt.current = performance.now();
    // 앞 문제와 같은 지문이면 지문은 넘기고 묻는 말부터 보여 준다.
    if (isSamePassage) screen.current?.querySelector(".asked")?.scrollIntoView({ block: "center" });
    else screen.current?.scrollTo({ top: 0 });
    watch.restart();
    const onVisibility = () => (document.hidden ? watch.pause() : watch.resume());
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [index, isSamePassage, watch]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
      const target = event.target as HTMLElement;
      if (target.closest("dialog")) return;
      if (event.key === "Enter") {
        // 누르고 있는 Enter가 다음 문제까지 넘기지 않게 한다.
        if (event.repeat) event.preventDefault();
        else if (!target.closest("a, button, input")) press(goOn);
        return;
      }
      // 한글 입력 상태에서도 같도록 글자가 아니라 자판의 자리로 본다. A~D로도 고른다.
      const key = /^(?:Digit|Numpad)([1-4])$|^Key([A-D])$/.exec(event.code);
      if (!key || event.repeat || event.shiftKey || target.closest("input")) return;
      event.preventDefault();
      const chosen = key[1] ? Number(key[1]) - 1 : LETTERS.indexOf(key[2] as (typeof LETTERS)[number]);
      press((current) => answer(current, chosen, watch.read()));
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [press, watch]);

  const left = session.picks.length - session.answers.length;
  return (
    <main ref={screen} className="quiz round practice" data-phase={session.phase}>
      <header>
        <Progress session={session} />
        <button type="button" onClick={() => leave(onQuit)}>
          끝내기
        </button>
        <RecordStatus brief />
      </header>
      <div className="deck">
        {Array.from({ length: Math.min(EDGES, left - (result ? 0 : 1)) }, (_, at) => (
          <i key={at} className="edge" style={{ "--depth": at + 1 } as CSSProperties} />
        ))}
        <Card key={index} pick={pick} result={result} />
      </div>
      <div className="answer">
        <ol
          className="options"
          style={{ "--longest": Math.max(...question.options.map(({ length }) => length)) } as CSSProperties}
        >
          {question.options.map((option, at) => {
            const isAnswer = at === question.answer;
            const isPicked = result?.picked === at;
            const mark = !result ? null : isAnswer ? "O" : isPicked ? "X" : null;
            return (
              <li key={option}>
                <button
                  type="button"
                  // disabled를 쓰면 초점을 잃으므로 눌러도 무시하게만 한다.
                  aria-disabled={result !== null}
                  data-picked={isPicked}
                  data-mark={mark}
                  onClick={() => press((current) => answer(current, at, watch.read()))}
                >
                  <span className="number">{LETTERS[at]}</span>
                  <span lang="en">{option}</span>
                  {mark && <Mark mark={mark} />}
                </button>
              </li>
            );
          })}
        </ol>
        {result && (
          <Explanation
            key={index} question={question} result={result} find={find} isFirstMiss={isFirstMiss}
            cue={practiceCue(session.answers, GOAL_SECONDS[question.kind] * 1000)}
            onCause={(cause) => press((current) => markCause(current, cause))}
          />
        )}
        <div className="next">
          {result ? (
            <GoOn
              isLast={left === 0} guess={!result.correct ? null : result.guessed ? "done" : "ask"}
              onGuess={() => press(markGuessed)} onNext={() => press(goOn)}
            />
          ) : (
            <button
              type="button" className="give-up"
              onClick={() => press((current) => answer(current, null, watch.read()))}
            >
              모르겠어요
            </button>
          )}
        </div>
      </div>
      {dialog}
    </main>
  );
}

function Card({ pick: { question, why }, result }: { pick: PracticePick; result: PracticeAnswer | null }) {
  const text = useRef<HTMLDivElement>(null);
  useEffect(() => text.current?.focus({ preventScroll: true }), []);
  return (
    <div className="card">
      <div className="face paper" data-long={question.text.length > LONG_TEXT}>
        {why.kind === "again" && (
          <strong className="flag">{why.days > 0 ? `${why.days}일 전에 틀렸어요` : "오늘 틀렸어요"}</strong>
        )}
        {/* 어느 유형인지는 힌트가 되므로 답한 뒤에 알려 준다. */}
        <p className="kind">
          Part {partOf(question.kind)}
          {result && partOf(question.kind) === 5 && ` ${KIND_NAMES[question.kind]}`}
        </p>
        <div ref={text} tabIndex={-1} className="sentence" lang="en">
          <QuestionText question={question} picked={result ? result.picked : undefined} />
        </div>
      </div>
    </div>
  );
}

/** 맞힌 문제, 다시 나올 문제(틀렸거나 찍음), 남은 문제를 이은 띠 */
function Progress({ session: { picks, answers } }: { session: PracticeSession }) {
  const right = answers.filter(isKnown).length;
  const guessed = answers.filter((each) => each.guessed).length;
  const wrong = answers.length - right - guessed;
  const left = picks.length - answers.length;
  return (
    <div className="track">
      <div className="track-bar" role="img" aria-label={`맞힘 ${right}개, 틀림 ${wrong}개, 찍음 ${guessed}개, 남음 ${left}개`}>
        <i data-kind="clean" style={{ flexGrow: right }} />
        <i data-kind="returning" style={{ flexGrow: wrong + guessed }} />
        <i data-kind="fresh" style={{ flexGrow: left }} />
      </div>
      <p>
        <b>{left}문제</b> 남음
        {wrong + guessed > 0 && (
          <span className="returning">
            {[wrong > 0 && `${wrong}문제 틀림`, guessed > 0 && `${guessed}문제 찍음`].filter(Boolean).join(", ")}
          </span>
        )}
      </p>
    </div>
  );
}

function GoOn({
  isLast, guess, onGuess, onNext,
}: {
  isLast: boolean;
  /** 맞힌 뒤에만 찍었는지 묻는다. 틀렸으면 null */
  guess: "ask" | "done" | null;
  onGuess: () => void;
  onNext: () => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  // 해설을 읽는 자리가 밀리지 않게 화면은 움직이지 않는다. `찍었어요`가 사라지면 초점을 이어받는다.
  useEffect(() => button.current?.focus({ preventScroll: true }), [guess]);
  return (
    <>
      {guess === "ask" && (
        <button type="button" onClick={onGuess}>
          찍었어요
        </button>
      )}
      {guess !== null && (
        <p role="status">{guess === "done" && `${RETRY_DAYS[0]}일 뒤에 다시 나와요`}</p>
      )}
      <button ref={button} type="button" className="primary" onClick={onNext}>
        {isLast ? "결과 보기" : "다음 문제"}
      </button>
    </>
  );
}
