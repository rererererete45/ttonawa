"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLanguage } from "@/app/language";
import { useLeaveGuard } from "@/app/leave-guard";
import { RecordStatus } from "@/app/records";
import { isLateNight, Tto, useReadyPictures, useShown } from "@/app/ttotto/line";
import { wordCue } from "@/app/ttotto/logic";
import { runNow } from "@/lib/quiz/review";
import {
  choose, giveUp, goOn, isHeard, isPrompt, NONE, NONE_TEXT, optionText, reveal, setExtras, submitTyped, type Answer, type Question, type QuestionType, type Session,
} from "@/lib/quiz/session";
import { createStopwatch } from "@/lib/quiz/stopwatch";
import type { Word } from "@/lib/words/rules";
import { Deck, langOf, noteOf } from "./deck";
import { setExtrasOn, vibrateWrong } from "./device";
import { Mark } from "./mark";
import { playRight, playWrong } from "./sound";
import { SPEAKER } from "./speak-button";
import { hush, speakWord, useCanSpeak } from "./speech";
import { Track } from "./track";

const MUTED = "M4.5 9.5v5h3l4.5 3.8V5.7L7.5 9.5zM16 9.8l4.4 4.4M20.4 9.8L16 14.2";

/** 정답이면 이만큼 뒤에 넘어간다 (명세서 5.1). */
const NEXT_MS = 750;
/** 소리를 켰으면 발음을 다 듣고 넘어간다. */
const NEXT_WITH_SOUND_MS = 1300;
/** 또또가 솟으면 말을 읽을 때까지 기다린다. 누르면 바로 넘어간다. */
const NEXT_WITH_TTOTTO_MS = 1700;
/** 보기에 없다고 맞혔으면 카드에 나온 답을 읽을 때까지 기다린다. */
const NEXT_WITH_ANSWER_MS = 2200;
/** 일본어는 맞힌 카드에 읽기나 뜻을 덧붙인다. 한 번 읽을 만큼 기다린다. */
const NEXT_WITH_NOTE_MS = 1200;
/** 화면이 바뀐 직후의 입력은 앞 화면을 두 번 누른 것으로 보고 받지 않는다. */
const SETTLE_MS = 300;

const NOTICES = {
  other_word: (typed: string) => `${typed}: 뜻은 맞지만 다른 단어예요. 다시 적어 주세요.`,
  not_english: () => "영어로 적어 주세요. 한글 입력 상태인지 확인해 주세요.",
};
/** 보기를 열기 전에 떠올릴 것 */
const RECALLS: Partial<Record<QuestionType, string>> = { ko2en: "단어가", ja_read: "읽기가", ko2ja: "단어가", ja_write: "한자가" };
const LEAVE = {
  title: "시험을 끝낼까요?",
  text: "지금까지 푼 답은 기록에 남아요. 못 본 단어는 다음 시험에 다시 나와요.",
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
  const { phase, notice, extras, recalledMs } = session;
  const hidden = recalledMs === null;
  const question = session.question!;
  const canSpeak = useCanSpeak(useLanguage());
  const spoken = extras.hear && canSpeak;
  const { dialog, leave } = useLeaveGuard(true, LEAVE, onQuit);
  const [greets] = useState(isLateNight);
  const cue = wordCue(session, greets);
  const leaps = useShown(cue) !== null && phase === "right";
  useReadyPictures();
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
      if (after.phase !== before.phase || after.recalledMs !== before.recalledMs) changedAt.current = performance.now();
      if (after.answers.length > before.answers.length) {
        onAnswer(after.answers.at(-1)!, before.question!.word);
      }
      if (after.phase === "right") playRight(runNow(after));
      if (after.phase === "wrong") {
        vibrateWrong();
        playWrong();
      }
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

  const hasNote = noteOf(question).length > 0;
  useEffect(() => {
    if (phase !== "right") return;
    const wait = question.isTrap ? NEXT_WITH_ANSWER_MS : leaps ? NEXT_WITH_TTOTTO_MS : spoken ? NEXT_WITH_SOUND_MS : hasNote ? NEXT_WITH_NOTE_MS : NEXT_MS;
    const timer = setTimeout(() => apply(goOn), wait);
    return () => clearTimeout(timer);
  }, [phase, question.number, question.isTrap, hasNote, apply, spoken, leaps]);

  // 듣는 문제는 나오자마자, 나머지는 답한 뒤에 들려준다. 뜻을 고르기 전에 들려주면 글이 아니라 소리로 맞힌다.
  const asksBySound = isHeard(question.type) && phase === "ask";
  const answered = phase !== "ask";
  useEffect(() => {
    if (spoken && (asksBySound || answered)) speakWord(question.word);
  }, [spoken, asksBySound, answered, question.number, question.word]);
  useEffect(() => hush, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
      const target = event.target as HTMLElement;
      if (target.closest("dialog")) return;
      if (event.key === "Enter" || event.key === " ") {
        // 누르고 있는 키가 다음 화면까지 넘기지 않게 한다.
        if (event.repeat) event.preventDefault();
        // 버튼, 링크, 입력 칸에서는 브라우저가 처리한다.
        else if (!target.closest("a, button, input")) {
          event.preventDefault();
          press((current) => (current.phase === "ask" ? reveal(current, watch.read()) : goOn(current)));
        }
        return;
      }
      // 한글 입력 상태에서도 같도록 글자가 아니라 자판의 자리로 본다 (명세서 10.2).
      if (event.code === "KeyP" && !event.repeat && !target.closest("input")) {
        const { question: now, phase: at } = latest.current;
        // 글로 묻는 문제에서 답하기 전에 들으면 힌트가 된다.
        if (now && (at !== "ask" || isHeard(now.type))) speakWord(now.word);
        return;
      }
      const digit = /^(?:Digit|Numpad)([1-5])$/.exec(event.code);
      if (!digit || event.repeat || event.shiftKey || target.closest("input")) return;
      event.preventDefault();
      press((current) => choose(current, digit[1] === "5" ? NONE : Number(digit[1]) - 1, watch.read()));
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [press, watch]);

  const last = session.answers.at(-1);
  const reason = reasons?.get(question.word.word_id) ?? null;
  const comesBack = session.queue.some(({ word }) => word.word_id === question.word.word_id);
  const onGiveUp = () => press((current) => giveUp(current, watch.read()));
  return (
    <main className="quiz round" data-phase={phase}>
      <header>
        <Track session={session} />
        {canSpeak && (
          <button
            type="button" className="sound" aria-pressed={extras.hear} aria-label="소리"
            onClick={() => {
              const next = { ...latest.current.extras, hear: !extras.hear };
              setExtrasOn(next);
              if (!next.hear) hush();
              apply((current) => setExtras(current, next));
            }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={extras.hear ? SPEAKER : MUTED} />
            </svg>
          </button>
        )}
        <button type="button" onClick={() => leave(onQuit)}>
          끝내기
        </button>
        <RecordStatus brief />
      </header>
      <Deck session={session} reason={reason} cue={cue} />
      <div className="answer">
        {question.type === "type" ? (
          <TypeAnswer
            key={question.number}
            phase={phase}
            typed={last?.user_answer ?? ""}
            notice={notice && NOTICES[notice.reason](notice.typed)}
            onSubmit={(text) => press((current) => submitTyped(current, text, watch.read()))}
            onGiveUp={onGiveUp}
          />
        ) : (
          <div className="choices" data-hidden={hidden}>
            <Options
              question={question}
              phase={phase}
              hidden={hidden}
              picked={phase === "ask" ? null : (last?.user_answer ?? null)}
              onChoose={(index) => press((current) => choose(current, index, watch.read()))}
            />
            {/* 보기는 자리만 차지한 채 보이지 않는다. 열어도 카드가 움직이지 않는다. */}
            {hidden && phase === "ask" && (
              <button type="button" className="recall" onClick={() => press((current) => reveal(current, watch.read()))}>
                <b>{RECALLS[question.type] ?? "뜻이"} 떠오르면 누르세요</b>
                <span>보기는 떠올린 다음에 보여요</span>
              </button>
            )}
          </div>
        )}
        {/* 답한 뒤에도 보기가 밀리지 않게, 같은 자리에서 내용만 바꾼다. */}
        {phase === "ask" && question.type !== "type" && (recalledMs === 0 || hidden ? (
          <button type="button" className="give-up" onClick={onGiveUp}>
            {question.isNew ? "처음 봐요" : "모르겠어요"}
          </button>
        ) : (
          <button type="button" className="none" onClick={() => press((current) => choose(current, NONE, watch.read()))}>
            {NONE_TEXT}
          </button>
        ))}
        {phase === "right" && (
          <p className="verdict" role="status">
            {question.isTrap ? "맞아요. 보기에 없었어요" : isPrompt(question.type, last!.response_ms) ? "정답이에요" : "맞았지만 오래 걸렸어요"}
            {comesBack ? <small>외웠는지 조금 뒤에 한 번 더 물어요</small> : reason && <small>{reason}</small>}
          </p>
        )}
        {leaps && (
          <div className="leap" onClick={() => press(goOn)}>
            <Tto key={question.number} cue={cue} slot="leap" />
          </div>
        )}
        {phase === "wrong" && <GoOn onNext={() => press(goOn)} />}
      </div>
      {dialog}
    </main>
  );
}

/** 틀리면 답을 읽고 직접 눌러야 넘어간다. */
function GoOn({ onNext }: { onNext: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => button.current?.focus(), []);
  return (
    <button
      ref={button}
      type="button"
      className="primary"
      aria-describedby="wrong-answer"
      onClick={onNext}
    >
      계속
    </button>
  );
}

function Options({
  question: { word, type, options }, phase, hidden, picked, onChoose,
}: {
  question: Question;
  phase: Session["phase"];
  /** 떠올리기 전이라 가려 두었는가 */
  hidden: boolean;
  picked: string | null;
  onChoose: (index: number) => void;
}) {
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    // 누른 단추가 사라지면 초점을 잃는다. 화면을 읽어 주는 기능이 보기부터 이어 읽게 한다.
    if (!hidden && document.activeElement === document.body) list.current?.focus({ preventScroll: true });
  }, [hidden]);
  return (
    <ol ref={list} tabIndex={-1} className="options">
      {options.map((option, index) => {
        const text = optionText(type, option);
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
              <span lang={langOf(type)}>{text}</span>
              {mark && <Mark mark={mark} />}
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
        <Mark mark={phase === "right" ? "O" : "X"} />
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
