"use client";

import { Fragment, memo, useEffect, useRef, type CSSProperties } from "react";
import type { Playing } from "@/lib/listening/player";
import { plainOf, type Line } from "@/lib/listening/rules";

/** 본문. 말하는 낱말에 불이 들어오고, 줄마다 따로 들을 수 있다. */
export function Script({
  lines, playing, korean, onPlay,
}: {
  lines: readonly Line[];
  playing: Playing;
  korean: boolean;
  onPlay: ((index: number) => void) | null;
}) {
  // 듣는 줄만 다시 그린다.
  const play = useRef(onPlay);
  useEffect(() => {
    play.current = onPlay;
  });
  return (
    <ol className="script">
      {lines.map((line, index) => {
        const now = playing.line === index;
        return (
          <ScriptLine
            key={line.line_id} line={line} index={index} now={now} korean={korean} canPlay={onPlay !== null}
            word={now ? playing.word : -1} turn={now ? playing.turn : null} play={play}
          />
        );
      })}
    </ol>
  );
}

const ScriptLine = memo(function ScriptLine({
  line, index, now, word, turn, korean, canPlay, play,
}: {
  line: Line;
  index: number;
  now: boolean;
  word: number;
  turn: number | null;
  korean: boolean;
  canPlay: boolean;
  play: { readonly current: ((index: number) => void) | null };
}) {
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (!now) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    row.current?.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
  }, [now]);
  return (
    <li ref={row} data-now={now}>
      <button type="button" className="one" disabled={!canPlay} aria-label={`${index + 1}번째 문장 듣기`} onClick={() => play.current?.(index)}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M8 5v14l11-7z" />
        </svg>
      </button>
      <div>
        <p lang="en">
          {plainOf(line.en).split(" ").map((text, at) => (
            <Fragment key={at}>
              <span data-lit={at === word}>{text}</span>{" "}
            </Fragment>
          ))}
        </p>
        {korean && line.ko && <p className="ko">{line.ko}</p>}
        {turn !== null && (
          <p className="turn" style={{ "--length": turn } as CSSProperties}>
            따라 말해 보세요
          </p>
        )}
      </div>
    </li>
  );
});
