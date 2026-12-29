"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLeaveGuard } from "@/app/leave-guard";
import { vibrateWrong } from "@/app/quiz/device";
import { Piles } from "@/app/quiz/quiz-result";
import { playRight, playWrong } from "@/app/quiz/sound";
import { RecordStatus, useRecords } from "@/app/records";
import { useStageThemeColor } from "@/app/theme-color";
import { clock } from "@/lib/clock";
import {
  answerHeard, heardEntry, nextHeard, startHeard, type HeardAnswer, type HeardItem, type HeardRound,
} from "@/lib/listening/heard";
import type { Player } from "@/lib/listening/player";
import { piecesOf, plainOf, type Line } from "@/lib/listening/rules";
import { deviceOf } from "@/lib/logs/entry";
import { holdLock, QUIZ_LOCK } from "@/lib/offline/pages";
import { LETTERS } from "@/lib/practice/rules";
import { createStopwatch } from "@/lib/quiz/stopwatch";
import { ListenProblem } from "./listen-problem";
import type { Listening } from "./use-listening";
import { usePlayer, usePlaying } from "./use-player";

const LEAVE = {
  title: "문제 풀기를 끝낼까요?",
  text: "지금까지 푼 답은 기록에 남아요.",
  stay: "계속 풀기",
  go: "끝내기",
};
/** 채점한 직후의 입력은 앞의 것을 두 번 누른 것으로 보고 받지 않는다. */
const SETTLE_MS = 300;

/** Part 1과 2를 하나씩 듣고 푼다. 글은 답한 뒤에만 보인다. */
export function HeardScreen({
  items, audioOf, onClose,
}: {
  items: readonly HeardItem[];
  audioOf: Listening["audioOf"];
  onClose: () => void;
}) {
  const [round, setRound] = useState<HeardRound>(() => startHeard(items));
  const [run, setRun] = useState(() => ({
    session_id: crypto.randomUUID(), scope: "range" as const, device: deviceOf(navigator.userAgent),
  }));
  const { recorder } = useRecords();
  const { dialog, leave } = useLeaveGuard(round.phase !== "done", LEAVE, onClose);
  const item = round.queue[0] ?? round.answers.at(-1)!.item;
  const { player, problem, retry } = usePlayer(item.article, audioOf);
  useStageThemeColor();

  const solving = round.phase !== "done";
  useEffect(() => {
    if (!solving) return;
    const release = holdLock(QUIZ_LOCK);
    return () => {
      release();
      void recorder?.sync();
    };
  }, [solving, recorder]);

  if (!solving) {
    return (
      <HeardResult
        round={round} onClose={onClose}
        onAgain={() => {
          setRun({ ...run, session_id: crypto.randomUUID() });
          setRound(startHeard(items));
        }}
      />
    );
  }
  const answered = round.phase === "answered" ? round.answers.at(-1)! : null;
  const turn = round.answers.length - (answered ? 1 : 0);
  const left = round.queue.length - (answered && (answered.correct || item.part === 2) ? 1 : 0);
  return (
    <main className="quiz round heard" data-phase={round.phase}>
      <header>
        <div className="track">
          <div className="track-bar" role="img" aria-label={`${round.total}문제 중 ${round.total - left}문제 풂`}>
            <i data-kind="clean" style={{ flexGrow: round.total - left }} />
            <i data-kind="fresh" style={{ flexGrow: left }} />
          </div>
          <p>
            <b>{left}문제</b> 남음
          </p>
        </div>
        <button type="button" onClick={() => leave(onClose)}>
          끝내기
        </button>
        <RecordStatus brief />
      </header>
      {problem ? (
        <div className="answer">
          <ListenProblem problem={problem} hasOld={false} />
          <button type="button" onClick={retry}>
            음원 다시 받기
          </button>
        </div>
      ) : (
        <Question
          key={turn} item={item} player={player} answered={answered}
          onAnswer={(picked, ms) => {
            const next = answerHeard(round, picked, ms);
            if (next === round) return;
            const answer = next.answers.at(-1)!;
            recorder?.record(heardEntry(answer, run, clock.now(), crypto.randomUUID()));
            if (answer.correct) playRight(1);
            else {
              vibrateWrong();
              playWrong();
            }
            setRound(next);
          }}
          onNext={() => {
            player?.stop();
            setRound(nextHeard(round));
          }}
        />
      )}
      {dialog}
    </main>
  );
}

const PART_TITLES = { 1: "문장을 듣고 뜻을 고르세요", 2: "이어질 말로 알맞은 것을 고르세요" } as const;

function Question({
  item, player, answered, onAnswer, onNext,
}: {
  item: HeardItem;
  player: Player | null;
  answered: HeardAnswer | null;
  onAnswer: (picked: number | null, ms: number) => void;
  onNext: () => void;
}) {
  const { article: { lines }, part, from, to, options, answer, note } = item;
  const [watch] = useState(() => createStopwatch(() => performance.now()));
  const shownAt = useRef(0);
  const next = useRef<HTMLButtonElement>(null);
  const playing = usePlaying(player);
  const listen = useCallback((rate = 1) => {
    player?.setRate(rate);
    void player?.play(from, to);
  }, [player, from, to]);

  useEffect(() => {
    watch.restart();
    shownAt.current = performance.now();
    // 실제 시험처럼 문제가 나오면 바로 들려준다.
    const timer = setTimeout(() => listen(), 350);
    return () => clearTimeout(timer);
  }, [watch, listen]);
  useEffect(() => {
    shownAt.current = performance.now();
    if (answered) next.current?.focus({ preventScroll: true });
  }, [answered]);

  const settled = () => performance.now() - shownAt.current >= SETTLE_MS;
  const pick = (at: number | null) => {
    if (answered || !settled()) return;
    player?.stop();
    onAnswer(at, watch.read());
  };
  const goOn = () => answered && settled() && onNext();
  const count = part === 1 ? options.length : 3;

  const keys = useRef<(event: KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    keys.current = (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing || event.repeat || event.shiftKey) return;
      const target = event.target as HTMLElement;
      if (target.closest("dialog")) return;
      if (event.key === "Enter" && !target.closest("a, button")) return goOn();
      if (event.code === "KeyR") return listen();
      const key = /^(?:Digit|Numpad)([1-4])$|^Key([A-D])$/.exec(event.code);
      const at = !key ? -1 : key[1] ? Number(key[1]) - 1 : LETTERS.indexOf(key[2] as (typeof LETTERS)[number]);
      if (at >= 0 && at < count) pick(at);
    };
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => keys.current(event);
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const heardLines = lines.slice(from, to + 1);
  return (
    <>
      <div className="deck">
        <div className="card">
          <div className="face paper">
            <p className="kind">Part {part}</p>
            {answered ? (
              <ol className="heard-lines">
                {heardLines.map((line, at) => (
                  <HeardLine
                    key={line.line_id} line={line} now={playing.line === from + at}
                    mark={part === 1 || at === 0 ? null : at - 1 === answer ? "right" : at - 1 === answered.picked ? "wrong" : null}
                    onPlay={() => {
                      player?.setRate(1);
                      void player?.play(from + at, from + at);
                    }}
                  />
                ))}
              </ol>
            ) : (
              <>
                <p className="ask">{PART_TITLES[part]}</p>
                <ol className="waves" aria-hidden="true" data-count={heardLines.length}>
                  {heardLines.map((line, at) => (
                    <li key={line.line_id} data-now={playing.line === from + at}>
                      {part === 1 ? "문장" : at === 0 ? "질문" : LETTERS[at - 1]}
                    </li>
                  ))}
                </ol>
              </>
            )}
            {answered && note && <p className="note">{note}</p>}
          </div>
        </div>
      </div>
      <div className="answer">
        <div className="actions hear">
          <button type="button" disabled={!player} aria-pressed={playing.playing} onClick={() => listen()}>
            {player ? "다시 듣기" : "음원을 받는 중이에요…"}
          </button>
          <button type="button" disabled={!player} onClick={() => listen(0.7)}>
            천천히 듣기
          </button>
        </div>
        <ol className={part === 1 ? "options meanings" : "options letters"}>
          {Array.from({ length: count }, (_, at) => {
            const mark = !answered ? null : at === answer ? "O" : at === answered.picked ? "X" : null;
            return (
              <li key={at}>
                <button
                  type="button" aria-disabled={answered !== null} data-picked={answered?.picked === at} data-mark={mark}
                  onClick={() => pick(at)}
                >
                  {part === 1 ? <span>{options[at]}</span> : <span className="number">{LETTERS[at]}</span>}
                  {mark && (
                    <b>
                      {mark}
                      <span className="hidden">{mark === "O" ? " 정답" : " 내가 고른 답"}</span>
                    </b>
                  )}
                </button>
              </li>
            );
          })}
        </ol>
        {answered ? (
          <button ref={next} type="button" className="primary" onClick={goOn}>
            다음
          </button>
        ) : (
          <button type="button" className="give-up" onClick={() => pick(null)}>
            모르겠어요
          </button>
        )}
      </div>
    </>
  );
}

/** 답한 뒤에 보이는 대본 한 줄. 누르면 그 줄만 다시 들린다. */
export function HeardLine({
  line, now, mark, onPlay,
}: {
  line: Line;
  now: boolean;
  mark: "right" | "wrong" | null;
  onPlay: () => void;
}) {
  const letter = (LETTERS as readonly string[]).includes(line.role) ? line.role : null;
  return (
    <li data-now={now} data-mark={mark}>
      <button type="button" onClick={onPlay}>
        {letter && <i>{letter}</i>}
        <span>
          <span lang="en">
            {piecesOf(line.en).map(({ text, blank }, at) => (blank === null ? text : <b key={at}>{text}</b>))}
          </span>
          {line.ko && <small>{line.ko}</small>}
        </span>
        {mark && <span className="hidden">{mark === "right" ? "정답" : "내가 고른 답"}</span>}
      </button>
    </li>
  );
}

function HeardResult({
  round: { answers, total }, onAgain, onClose,
}: {
  round: HeardRound;
  onAgain: () => void;
  onClose: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const missed = answers.filter(({ attempt, correct }) => attempt === 1 && !correct);
  return (
    <main className="result heard-result">
      <section className="desk">
        <h1 ref={heading} tabIndex={-1}>
          {total}문제 중 {total - missed.length}문제를 한 번에 맞혔어요
        </h1>
        <Piles clean={total - missed.length} missed={missed.length} />
        <div className="actions">
          <button type="button" onClick={onAgain}>
            처음부터 다시
          </button>
          <button type="button" className="primary" onClick={onClose}>
            돌아가기
          </button>
        </div>
      </section>
      <div className="page">
        <RecordStatus />
        {missed.length > 0 && (
          <section aria-labelledby="missed-title">
            <h2 id="missed-title">틀린 문제 {missed.length}개</h2>
            <p className="hint">3일 뒤부터 듣기 목록의 다시 풀 문제에 나와요. 서로 다른 날에 두 번 맞히면 빠져요.</p>
            <ul className="missed-questions">
              {missed.map(({ item: { article: { lines }, line_id, from, answer, part, note } }) => {
                const asked = lines[from];
                const right = part === 2 ? lines[from + 1 + answer] : null;
                return (
                  <li key={line_id}>
                    <p className="sentence" lang="en">{plainOf(asked.en)}</p>
                    {right && <p lang="en" className="right">{LETTERS[answer]}. {plainOf(right.en)}</p>}
                    <p className="ko">{[asked.ko, right?.ko].filter(Boolean).join(" ")}</p>
                    {note && <p className="note">{note}</p>}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
