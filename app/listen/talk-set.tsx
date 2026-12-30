"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLeaveGuard } from "@/app/leave-guard";
import { vibrateWrong } from "@/app/quiz/device";
import { Mark } from "@/app/quiz/mark";
import { playRight, playWrong } from "@/app/quiz/sound";
import { RecordStatus, useRecords } from "@/app/records";
import { clock } from "@/lib/clock";
import { setEntries, type Picks } from "@/lib/listening/heard";
import type { Player } from "@/lib/listening/player";
import { lastToHear, plainOf, type Article, type ListenQuestion } from "@/lib/listening/rules";
import { deviceOf } from "@/lib/logs/entry";
import { holdLock, QUIZ_LOCK } from "@/lib/offline/pages";
import { LETTERS } from "@/lib/practice/rules";
import { createStopwatch } from "@/lib/quiz/stopwatch";
import { HeardLine } from "./heard-round";
import { usePlaying } from "./use-player";

const LEAVE = {
  title: "문제 풀기를 끝낼까요?",
  text: "아직 채점하지 않은 답은 기록에 남지 않아요.",
  stay: "계속 풀기",
  go: "끝내기",
};

/**
 * Part 3과 4의 한 벌. 실제 시험에서 점수가 오르는 차례대로 푼다.
 * 문제를 먼저 읽고, 들으면서 고르고, 채점한 뒤 답을 알려 준 문장을 다시 듣는다.
 */
export function TalkSet({
  article, part, player, onClose, onScript, onNext, nextLabel = "다음", session, children,
}: {
  article: Article;
  part: 3 | 4;
  /** 음원을 받는 동안에는 null. 그동안 문제를 읽을 수 있다. */
  player: Player | null;
  onClose: () => void;
  /** 대본을 보며 듣는 화면으로. 이어서 풀 때는 없다. */
  onScript?: () => void;
  /** 여러 세트를 이어서 풀 때, 채점한 뒤 다음으로 넘어간다. */
  onNext?: (picks: Picks) => void;
  nextLabel?: string;
  session?: string;
  /** 맨 위에 보일 진행 */
  children?: ReactNode;
}) {
  const { questions, title } = article;
  const { recorder } = useRecords();
  const [picks, setPicks] = useState<Picks>(() => questions.map(() => null));
  const [step, setStep] = useState<"read" | "listen" | "done">("read");
  const [watch] = useState(() => createStopwatch(() => performance.now()));
  const [run] = useState(() => ({
    session_id: session ?? crypto.randomUUID(), scope: "range" as const, device: deviceOf(navigator.userAgent),
  }));
  const { dialog, leave } = useLeaveGuard(step === "listen", LEAVE, onClose);
  const screen = useRef<HTMLElement>(null);
  const playing = usePlaying(player);
  const last = lastToHear(article);

  useEffect(() => {
    if (step !== "listen") return;
    const release = holdLock(QUIZ_LOCK);
    return () => {
      release();
      void recorder?.sync();
    };
  }, [step, recorder]);
  useEffect(() => () => player?.stop(), [player]);

  const done = step === "done";
  const right = questions.filter(({ answer }, at) => picks[at] === answer).length;
  const hear = () => {
    player?.setRate(1);
    void player?.play(0, last);
  };
  const start = () => {
    watch.restart();
    setStep("listen");
    hear();
  };
  const grade = () => {
    player?.stop();
    const entries = setEntries(part, questions, picks, watch.read(), run, clock.now(), () => crypto.randomUUID());
    entries.forEach((entry) => recorder?.record(entry));
    if (entries.every(({ correct }) => correct)) playRight(entries.length);
    else {
      vibrateWrong();
      playWrong();
    }
    setStep("done");
    screen.current?.scrollTo({ top: 0 });
  };
  const progress = playing.playing ? Math.min(1, (playing.line + 1) / (last + 1)) : 0;

  return (
    <main ref={screen} className="quiz talk-set" data-step={step}>
      <header>
        {children}
        <button type="button" onClick={() => leave(onClose)}>
          끝내기
        </button>
        <RecordStatus brief />
      </header>
      <h1>{done ? `${questions.length}문제 중 ${right}문제를 맞혔어요` : title}</h1>
      <p className="hint" role="status">
        {step === "read"
          ? `문제 ${questions.length}개를 먼저 읽어 보세요. 무엇을 들을지 알고 들으면 답이 들려요.`
          : step === "listen"
            ? "들으면서 고르세요. 답은 대개 문제 순서대로 나와요."
            : "답을 알려 준 문장을 눌러 다시 들어 보세요."}
      </p>
      <ol className="talk-questions">
        {questions.map((question, at) => (
          <Asked
            key={question.line_id} question={question} at={at} article={article} picked={picks[at]} done={done}
            now={playing.line} onPick={(choice) => setPicks(picks.map((each, slot) => (slot === at ? choice : each)))}
            onPlay={(index) => {
              player?.setRate(1);
              void player?.play(index, index);
            }}
          />
        ))}
      </ol>
      {done && onNext && <WholeScript article={article} last={last} now={playing.line} player={player} />}
      <footer>
        {step !== "read" && (
          <div className="hearing" role="img" aria-label={playing.playing ? "듣는 중" : "멈춤"}>
            <i style={{ width: `${progress * 100}%` }} />
          </div>
        )}
        {step === "read" && (
          <button type="button" className="primary" disabled={!player} onClick={start}>
            {player ? "다 읽었어요, 듣기 시작" : "음원을 받는 중이에요…"}
          </button>
        )}
        {step === "listen" && (
          <div className="actions">
            <button type="button" onClick={() => (playing.playing ? player?.stop() : hear())}>
              {playing.playing ? "멈추기" : "처음부터 다시 듣기"}
            </button>
            <button type="button" className="primary" disabled={!recorder} onClick={grade}>
              {picks.includes(null) ? `채점하기 (${picks.filter((each) => each === null).length}문제 남음)` : "채점하기"}
            </button>
          </div>
        )}
        {done && (
          <div className="actions">
            {onScript && (
              <button type="button" onClick={onScript}>
                대본 보며 듣기
              </button>
            )}
            <button type="button" className="primary" onClick={() => (onNext ? onNext(picks) : onClose())}>
              {onNext ? nextLabel : "마치기"}
            </button>
          </div>
        )}
      </footer>
      {dialog}
    </main>
  );
}

/** 이어서 풀 때는 다른 화면으로 가지 않고 그 자리에서 대본을 펼쳐 한 줄씩 다시 듣는다. */
export function WholeScript({
  article: { lines }, last, now, player,
}: {
  article: Article;
  last: number;
  now: number;
  player: Player | null;
}) {
  return (
    <details className="whole-script">
      <summary>대본 전체 보기</summary>
      <ol className="heard-lines">
        {lines.slice(0, last + 1).map((line, at) => (
          <HeardLine
            key={line.line_id} line={line} now={now === at} mark={null}
            onPlay={() => {
              player?.setRate(1);
              void player?.play(at, at);
            }}
          />
        ))}
      </ol>
    </details>
  );
}

export function Asked({
  question: { line_id, choices, answer, evidence, graphic, note }, at, article: { lines }, picked, done, now, onPick, onPlay,
}: {
  question: ListenQuestion;
  at: number;
  article: Article;
  picked: number | null;
  done: boolean;
  now: number;
  onPick: (choice: number) => void;
  onPlay: (index: number) => void;
}) {
  const asked = lines.find((line) => line.line_id === line_id)!;
  const title = `talk-${line_id}`;
  return (
    <li>
      <h2 id={title}>
        <span>{at + 1}</span>
        <span>
          <span lang="en">{plainOf(asked.en)}</span>
          {done && asked.ko && <small>{asked.ko}</small>}
        </span>
      </h2>
      {graphic && <Graphic text={graphic} />}
      <ol className="options" role="radiogroup" aria-labelledby={title}>
        {choices.map((choice, slot) => {
          const mark = !done ? null : slot === answer ? "O" : slot === picked ? "X" : null;
          return (
            <li key={choice} role="none">
              <button
                type="button" role="radio" aria-checked={picked === slot} aria-disabled={done}
                data-picked={picked === slot} data-mark={mark} onClick={() => !done && onPick(slot)}
              >
                <span className="number">{LETTERS[slot]}</span>
                <span lang="en">{choice}</span>
                {mark && <Mark mark={mark} />}
              </button>
            </li>
          );
        })}
      </ol>
      {done && (
        <div className="evidence">
          {picked === null && <p>고르지 않아 틀린 것으로 셌어요.</p>}
          <ol className="heard-lines">
            {evidence.map((id) => {
              const index = lines.findIndex((line) => line.line_id === id);
              return <HeardLine key={id} line={lines[index]} now={now === index} mark={null} onPlay={() => onPlay(index)} />;
            })}
          </ol>
          {note && <p className="note">{note}</p>}
        </div>
      )}
    </li>
  );
}

/** 표나 지도를 보고 푸는 문제의 자료. 교재의 것이 아니라 대본에 맞게 만든 것이다. */
export function Graphic({ text }: { text: string }) {
  const rows = text.split("\n").map((row) => row.split("|").map((cell) => cell.trim()));
  return (
    <table className="graphic" lang="en">
      <tbody>
        {rows.map((cells, at) => (
          <tr key={at}>
            {cells.map((cell, slot) => (slot === 0 ? <th key={slot} scope="row">{cell}</th> : <td key={slot}>{cell}</td>))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
