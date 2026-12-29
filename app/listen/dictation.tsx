"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLeaveGuard } from "@/app/leave-guard";
import { vibrateWrong } from "@/app/quiz/device";
import { Piles } from "@/app/quiz/quiz-result";
import { playRight, playWrong } from "@/app/quiz/sound";
import { RecordStatus } from "@/app/records";
import type { Player } from "@/lib/listening/player";
import { blanksOf, isSame, piecesOf, type Article, type Line } from "@/lib/listening/rules";
import {
  answerLine, chipsOf, nextLine, type Dictation, type DictationAnswer,
} from "@/lib/listening/session";
import { createRandom } from "@/lib/quiz/random";
import { createStopwatch } from "@/lib/quiz/stopwatch";
import { usePlaying } from "./article-screen";

const LEAVE = {
  title: "빈칸 채우기를 끝낼까요?",
  text: "지금까지 푼 답은 기록에 남아요.",
  stay: "계속 풀기",
  go: "끝내기",
};
/** 채점한 직후의 입력은 앞의 것을 두 번 누른 것으로 보고 받지 않는다. */
const SETTLE_MS = 300;
/** 직접 쓰기를 골랐는지는 이 기기에서만 기억한다. */
const TYPING = "ttonawa.listen.typing";
const readTyping = () => {
  try {
    return localStorage.getItem(TYPING) === "on";
  } catch {
    return false;
  }
};

export function DictationRound({
  round, article, player, onChange, onAnswer, onQuit,
}: {
  round: Dictation;
  article: Article;
  player: Player;
  onChange: (round: Dictation) => void;
  onAnswer: (answer: DictationAnswer) => void;
  onQuit: () => void;
}) {
  const { dialog, leave } = useLeaveGuard(true, LEAVE, onQuit);
  const [typing, setTyping] = useState(readTyping);
  const turn = round.answers.length - (round.phase === "answered" ? 1 : 0);
  const cleared = round.total - round.queue.length + (round.phase === "answered" && round.answers.at(-1)!.correct ? 1 : 0);
  return (
    <main className="quiz round dictation" data-phase={round.phase}>
      <header>
        <div className="track">
          <div className="track-bar" role="img" aria-label={`${round.total}문장 중 ${cleared}문장 채움`}>
            <i data-kind="clean" style={{ flexGrow: cleared }} />
            <i data-kind="fresh" style={{ flexGrow: round.total - cleared }} />
          </div>
          <p>
            <b>{round.total - cleared}문장</b> 남음
          </p>
        </div>
        <button type="button" onClick={() => leave(onQuit)}>
          끝내기
        </button>
        <RecordStatus brief />
      </header>
      <Question
        key={turn} line={round.queue[0]} article={article} player={player} typing={typing}
        answered={round.phase === "answered" ? round.answers.at(-1)! : null}
        onTyping={(on) => {
          setTyping(on);
          try {
            localStorage.setItem(TYPING, on ? "on" : "off");
          } catch {
            // 다음에 고르기로 시작할 뿐이다.
          }
        }}
        onAnswer={(filled, ms) => {
          const next = answerLine(round, filled, ms);
          if (next === round) return;
          const answer = next.answers.at(-1)!;
          onAnswer(answer);
          if (answer.correct) playRight(1);
          else {
            vibrateWrong();
            playWrong();
          }
          onChange(next);
        }}
        onNext={() => {
          player.stop();
          onChange(nextLine(round));
        }}
      />
      {dialog}
    </main>
  );
}

function Question({
  line, article: { lines }, player, typing, answered, onTyping, onAnswer, onNext,
}: {
  line: Line;
  article: Article;
  player: Player;
  typing: boolean;
  answered: DictationAnswer | null;
  onTyping: (on: boolean) => void;
  onAnswer: (filled: readonly string[], ms: number) => void;
  onNext: () => void;
}) {
  const answers = useMemo(() => blanksOf(line.en), [line]);
  const [chips] = useState(() => chipsOf(line, lines, createRandom(crypto.getRandomValues(new Uint32Array(1))[0])));
  const [filled, setFilled] = useState<readonly string[]>(() => answers.map(() => ""));
  const [watch] = useState(() => createStopwatch(() => performance.now()));
  const shownAt = useRef(0);
  const playing = usePlaying(player);
  const index = lines.findIndex(({ line_id }) => line_id === line.line_id);
  const listen = useCallback((rate = 1) => {
    player.setRate(rate);
    void player.play(index, index);
  }, [player, index]);

  useEffect(() => {
    watch.restart();
    shownAt.current = performance.now();
    // 문제가 나오면 한 번 들려준다.
    const timer = setTimeout(() => listen(), 250);
    return () => clearTimeout(timer);
  }, [watch, listen]);
  useEffect(() => {
    shownAt.current = performance.now();
  }, [answered]);

  const full = filled.every((each) => each.trim() !== "");
  const settled = () => performance.now() - shownAt.current >= SETTLE_MS;
  const check = (values: readonly string[]) => settled() && onAnswer(values, watch.read());
  const next = () => settled() && onNext();
  const fill = (text: string) => {
    const empty = filled.findIndex((each) => each === "");
    if (empty >= 0) setFilled(filled.map((each, at) => (at === empty ? text : each)));
  };
  const clear = (at: number) => setFilled(filled.map((each, slot) => (slot === at ? "" : each)));

  const keys = useRef<(event: KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    keys.current = (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
      const target = event.target as HTMLElement;
      if (target.closest("dialog")) return;
      if (event.key === "Enter" && !event.repeat && !target.closest("a, button")) {
        event.preventDefault();
        if (answered) next();
        else if (full) check(filled);
        return;
      }
      if (target.closest("input") || event.shiftKey || event.repeat) return;
      if (event.code === "KeyR") listen();
      const digit = /^(?:Digit|Numpad)([1-9])$/.exec(event.code);
      const chip = digit && !typing && !answered ? chips[Number(digit[1]) - 1] : undefined;
      if (chip && !filled.includes(chip)) fill(chip);
      if (event.key === "Backspace" && !typing && !answered) {
        const last = filled.findLastIndex((each) => each !== "");
        if (last >= 0) clear(last);
      }
    };
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => keys.current(event);
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <div className="deck">
        <div className="card">
          <div className="face paper">
            <p className="kind">듣고 빈칸 채우기</p>
            <p className="sentence" lang="en">
              {piecesOf(line.en).map(({ text, blank }, at) => {
                if (blank === null) return <span key={at}>{text}</span>;
                const value = answered ? answered.filled[blank] ?? "" : filled[blank];
                if (answered) return <Graded key={at} answer={text} value={value} />;
                return typing ? (
                  <input
                    key={at} type="text" lang="en" aria-label={`${blank + 1}번째 빈칸`} autoFocus={blank === 0}
                    autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
                    // 적은 만큼 늘어난다. 정답의 길이는 알려 주지 않는다.
                    size={Math.max(8, value.length + 1)} value={value}
                    onChange={(event) => setFilled(filled.map((each, slot) => (slot === blank ? event.target.value : each)))}
                  />
                ) : (
                  <button
                    key={at} type="button" className="slot" data-filled={value !== ""} disabled={value === ""}
                    aria-label={value ? `${value} 빼기` : `${blank + 1}번째 빈칸`} onClick={() => clear(blank)}
                  >
                    {value || " "}
                  </button>
                );
              })}
            </p>
            {answered && line.ko && <p className="ko">{line.ko}</p>}
          </div>
        </div>
      </div>
      <div className="answer">
        <div className="actions hear">
          <button type="button" aria-pressed={playing.playing} onClick={() => listen()}>
            다시 듣기
          </button>
          <button type="button" onClick={() => listen(0.7)}>
            천천히 듣기
          </button>
        </div>
        {!answered && !typing && (
          <ul className="chips">
            {chips.map((chip) => (
              <li key={chip}>
                <button type="button" lang="en" disabled={filled.includes(chip) || full} onClick={() => fill(chip)}>
                  {chip}
                </button>
              </li>
            ))}
          </ul>
        )}
        {answered ? (
          <p className="verdict" role="status" data-correct={answered.correct}>
            {answered.correct ? "정답이에요" : "몇 문장 뒤에 또 나와요"}
          </p>
        ) : (
          <label className="switch">
            <input
              type="checkbox" checked={typing}
              onChange={(event) => {
                setFilled(answers.map(() => ""));
                onTyping(event.target.checked);
              }}
            />
            보기 없이 직접 쓰기
          </label>
        )}
        {answered ? (
          <button type="button" className="primary" autoFocus onClick={next}>
            다음
          </button>
        ) : (
          <div className="actions">
            <button type="button" onClick={() => check(answers.map(() => ""))}>
              모르겠어요
            </button>
            <button type="button" className="primary" disabled={!full} onClick={() => check(filled)}>
              확인하기
            </button>
          </div>
        )}
      </div>
    </>
  );
}

function Graded({ answer, value }: { answer: string; value: string }) {
  const right = isSame(value, answer);
  return (
    <>
      {!right && value && (
        <>
          <del>
            <span className="hidden">내 답 </span>
            {value}
          </del>{" "}
        </>
      )}
      <ins data-right={right}>
        <span className="hidden">정답 </span>
        {answer}
      </ins>
    </>
  );
}

export function DictationResult({
  round: { answers, total }, onAgain, onClose,
}: {
  round: Dictation;
  onAgain: () => void;
  onClose: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const missed = answers.filter(({ attempt, correct }) => attempt === 1 && !correct);
  return (
    <main className="result dictation-result">
      <section className="desk">
        <h1 ref={heading} tabIndex={-1}>
          {total}문장을 모두 채웠어요
        </h1>
        <Piles clean={total - missed.length} missed={missed.length} />
        <div className="actions">
          <button type="button" onClick={onAgain}>
            처음부터 다시
          </button>
          <button type="button" className="primary" onClick={onClose}>
            본문으로
          </button>
        </div>
      </section>
      <div className="page">
        <RecordStatus />
        {missed.length > 0 && (
          <section aria-labelledby="missed-title">
            <h2 id="missed-title">틀린 문장 {missed.length}개</h2>
            <p className="hint">본문 화면에서 틀린 문장만 골라 다시 풀 수 있어요. 서로 다른 날에 두 번 맞히면 빠져요.</p>
            <ul className="missed-questions">
              {missed.map(({ line, filled }) => (
                <li key={line.line_id}>
                  <p className="sentence" lang="en">
                    {piecesOf(line.en).map(({ text, blank }, at) =>
                      blank === null ? <span key={at}>{text}</span> : <Graded key={at} answer={text} value={filled[blank] ?? ""} />)}
                  </p>
                  <p className="ko">{line.ko}</p>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
