"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLeaveGuard } from "@/app/leave-guard";
import { RecordStatus } from "@/app/records";
import {
  choose, giveUp, goOn, submitTyped, type Answer, type Question, type Session,
} from "@/lib/quiz/session";
import { createStopwatch } from "@/lib/quiz/stopwatch";
import type { Word } from "@/lib/words/rules";
import { vibrateWrong } from "./device";
import { WaitingLine } from "./waiting-line";

/** 정답이면 이만큼 뒤에 넘어간다 (명세서 5.1). */
const NEXT_MS = 750;
/** 화면이 바뀐 직후의 입력은 앞 화면을 두 번 누른 것으로 보고 받지 않는다. */
const SETTLE_MS = 300;

const LABELS = { en2ko: "알맞은 뜻 고르기", ko2en: "알맞은 단어 고르기", type: "영어로 쓰기" };
const NOTICES = {
  other_word: (typed: string) => `${typed}: 뜻은 맞지만 다른 단어예요. 다시 적어 주세요.`,
  not_english: () => "영어로 적어 주세요. 한글 입력 상태인지 확인해 주세요.",
};
const LEAVE = {
  title: "시험을 끝낼까요?",
  text: "지금까지 푼 답은 기록에 남아요. 남은 문제는 이어서 풀 수 없어요.",
  stay: "계속 풀기",
  go: "끝내기",
};

export function QuizRound({
  session, reasons, onChange, onAnswer, onQuit,
}: {
  session: Session;
  /** 오늘의 추천이면 단어마다 추천한 이유. 답한 뒤에만 보여 준다. */
  reasons: ReadonlyMap<string, string> | null;
  onChange: (session: Session) => void;
  /** 답 하나가 정해질 때마다 한 번 */
  onAnswer: (answer: Answer, word: Word) => void;
  onQuit: () => void;
}) {
  const { phase, notice } = session;
  const question = session.question!;
  const { dialog, leave } = useLeaveGuard(true, LEAVE, onQuit);
  const [watch] = useState(() => createStopwatch(() => performance.now()));
  /** 화면이 다시 그려지기 전에 또 눌러도 한 번만 받도록 최신 상태를 따로 둔다. */
  const latest = useRef(session);
  const changedAt = useRef(0);

  const apply = useCallback(
    (step: (current: Session) => Session) => {
      const before = latest.current;
      const after = step(before);
      if (after === before) return;
      latest.current = after;
      if (after.phase !== before.phase) changedAt.current = performance.now();
      if (after.answers.length > before.answers.length) {
        onAnswer(after.answers.at(-1)!, before.question!.word);
      }
      if (after.phase === "wrong") vibrateWrong();
      // 다시 입력받을 때는 시간도 다시 잰다.
      if (after.notice !== before.notice) watch.restart();
      onChange(after);
    },
    [onChange, onAnswer, watch],
  );
  /** 사람이 누른 것 */
  const press = useCallback(
    (step: (current: Session) => Session) => {
      if (performance.now() - changedAt.current >= SETTLE_MS) apply(step);
    },
    [apply],
  );

  useEffect(() => {
    changedAt.current = performance.now();
    watch.restart();
    const onVisibility = () => (document.hidden ? watch.pause() : watch.resume());
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [question.number, watch]);

  useEffect(() => {
    if (phase !== "right") return;
    const timer = setTimeout(() => apply(goOn), NEXT_MS);
    return () => clearTimeout(timer);
  }, [phase, question.number, apply]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
      const target = event.target as HTMLElement;
      if (target.closest("dialog")) return;
      if (event.key === "Enter") {
        // 누르고 있는 Enter가 다음 화면까지 넘기지 않게 한다.
        if (event.repeat) event.preventDefault();
        // 버튼, 링크, 입력 칸의 Enter는 브라우저가 처리한다.
        else if (!target.closest("a, button, input")) press(goOn);
        return;
      }
      // 한글 입력 상태에서도 같도록 글자가 아니라 자판의 자리로 본다 (명세서 10.2).
      const digit = /^(?:Digit|Numpad)([1-4])$/.exec(event.code);
      if (!digit || event.repeat || event.shiftKey || target.closest("input")) return;
      event.preventDefault();
      press((current) => choose(current, Number(digit[1]) - 1, watch.read()));
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [press, watch]);

  const last = session.answers.at(-1);
  const reason = reasons?.get(question.word.word_id) ?? null;
  return (
    <main className="quiz round" data-phase={phase}>
      <header>
        <WaitingLine session={session} />
        <button type="button" onClick={() => leave(onQuit)}>
          끝내기
        </button>
        <RecordStatus brief />
      </header>
      <QuestionText key={`question-${question.number}`} question={question} />
      <div className="answer">
        {question.type === "type" ? (
          <TypeAnswer
            key={question.number}
            phase={phase}
            typed={last?.user_answer ?? ""}
            notice={notice && NOTICES[notice.reason](notice.typed)}
            onSubmit={(text) => press((current) => submitTyped(current, text, watch.read()))}
            onGiveUp={() => press((current) => giveUp(current, watch.read()))}
          />
        ) : (
          <Options
            question={question}
            phase={phase}
            picked={phase === "ask" ? null : (last?.user_answer ?? null)}
            onChoose={(index) => press((current) => choose(current, index, watch.read()))}
          />
        )}
        {phase === "right" && (
          <p className="verdict right" role="status">
            <b>O</b> 정답이에요
            {reason && <small>{reason}</small>}
          </p>
        )}
        {phase === "wrong" && (
          <WrongAnswer
            question={question}
            userAnswer={last?.user_answer ?? ""}
            reason={reason}
            onNext={() => press(goOn)}
          />
        )}
      </div>
      {dialog}
    </main>
  );
}

function QuestionText({ question: { word, type, again } }: { question: Question }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // 쓰기는 입력 칸이 초점을 받는다.
    if (type !== "type") heading.current?.focus();
  }, [type]);
  const english = type === "en2ko";
  return (
    <div className="question">
      <p className="kind">
        {again && <strong>또 나왔어요</strong>}
        {LABELS[type]}
      </p>
      <h1 ref={heading} tabIndex={-1} lang={english ? "en" : undefined}>
        {english ? word.word : word.meaning}
      </h1>
      <p className="pos">{word.pos}</p>
    </div>
  );
}

function Options({
  question: { word, type, options }, phase, picked, onChoose,
}: {
  question: Question;
  phase: Session["phase"];
  picked: string | null;
  onChoose: (index: number) => void;
}) {
  return (
    <ol className="options">
      {options.map((option, index) => {
        const text = type === "en2ko" ? option.meaning : option.word;
        const isAnswer = option.word_id === word.word_id;
        const isPicked = picked === text;
        const mark = phase === "ask" ? null : isAnswer ? "O" : isPicked ? "X" : null;
        return (
          <li key={option.word_id}>
            <button
              type="button"
              // disabled를 쓰면 초점을 잃으므로 눌러도 무시하게만 한다.
              aria-disabled={phase !== "ask"}
              data-picked={isPicked}
              data-mark={mark}
              onClick={() => onChoose(index)}
            >
              <span className="number">{index + 1}</span>
              <span lang={type === "ko2en" ? "en" : undefined}>{text}</span>
              {mark && (
                <b>
                  {mark}
                  <span className="hidden">{isAnswer ? " 정답" : " 내가 고른 답"}</span>
                </b>
              )}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function TypeAnswer({
  phase, typed, notice, onSubmit, onGiveUp,
}: {
  phase: Session["phase"];
  typed: string;
  notice: string | null;
  onSubmit: (text: string) => void;
  onGiveUp: () => void;
}) {
  const [text, setText] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
    // 안내가 나오면 바로 고쳐 쓸 수 있게 적은 것을 골라 둔다.
    if (notice) input.current?.select();
  }, [notice]);

  if (phase !== "ask") {
    return (
      <p className="typed" data-mark={phase === "right" ? "O" : "X"}>
        <span className="hidden">내가 쓴 답: </span>
        <span lang="en">{typed || "모르겠어요"}</span>
      </p>
    );
  }
  return (
    <form
      className="type-form"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(text);
      }}
    >
      <input
        ref={input}
        type="text"
        lang="en"
        aria-label="영어 단어"
        aria-describedby="type-notice"
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="done"
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          // 한글을 조합하던 Enter는 글자를 끝맺는 것이지 답을 내는 것이 아니다.
          // 조합이 끝난 뒤에 Enter를 알리는 브라우저는 keyCode 229로 구분한다.
          const composing = event.nativeEvent.isComposing || event.keyCode === 229;
          if (event.key === "Enter" && composing) event.preventDefault();
        }}
      />
      <p id="type-notice" role="status">
        {notice}
      </p>
      <div className="actions">
        <button type="submit" className="primary">
          확인하기
        </button>
        <button type="button" onClick={onGiveUp}>
          모르겠어요
        </button>
      </div>
    </form>
  );
}

/** 정답과 뜻, 내가 고른 보기의 뜻을 보여 준다. 계속을 눌러야 넘어간다. */
function WrongAnswer({
  question: { word, type, options }, userAnswer, reason, onNext,
}: {
  question: Question;
  userAnswer: string;
  reason: string | null;
  onNext: () => void;
}) {
  const next = useRef<HTMLButtonElement>(null);
  useEffect(() => next.current?.focus(), []);
  const picked = options.find(
    (option) => (type === "en2ko" ? option.meaning : option.word) === userAnswer,
  );
  return (
    <div className="wrong-answer">
      <dl id="wrong-answer">
        <div className="right">
          <dt>정답</dt>
          <dd>
            <b lang="en">{word.word}</b> {word.meaning}
          </dd>
        </div>
        {picked && (
          <div className="wrong">
            <dt>고른 답</dt>
            <dd>
              <b lang="en">{picked.word}</b> {picked.meaning}
            </dd>
          </div>
        )}
        {reason && (
          <div>
            <dt>나온 까닭</dt>
            <dd>{reason}</dd>
          </div>
        )}
      </dl>
      <button
        ref={next}
        type="button"
        className="primary"
        aria-describedby="wrong-answer"
        onClick={onNext}
      >
        계속
      </button>
    </div>
  );
}
