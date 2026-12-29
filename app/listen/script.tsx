"use client";

import { Fragment, memo, useEffect, useRef, useState, type CSSProperties } from "react";
import type { Playing } from "@/lib/listening/player";
import { plainOf, type Line, type Role } from "@/lib/listening/rules";

const ROLE_NAMES: Partial<Record<Role, string>> = { M: "남", W: "여", Q: "질문" };

/** 본문. 말하는 낱말에 불이 들어오고, 줄마다 따로 들을 수 있다. 영어를 가리면 글자 대신 막대가 보인다. */
export function Script({
  lines, playing, english, korean, onPlay,
}: {
  lines: readonly Line[];
  playing: Playing;
  english: boolean;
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
            // 스위치를 바꾸면 한 줄씩 열어 본 것은 다시 가린다.
            key={`${line.line_id} ${english}`}
            line={line} index={index} now={now} english={english} korean={korean} canPlay={onPlay !== null}
            word={now ? playing.word : -1} turn={now ? playing.turn : null} play={play}
          />
        );
      })}
    </ol>
  );
}

const ScriptLine = memo(function ScriptLine({
  line, index, now, word, turn, english, korean, canPlay, play,
}: {
  line: Line;
  index: number;
  now: boolean;
  word: number;
  turn: number | null;
  english: boolean;
  korean: boolean;
  canPlay: boolean;
  play: { readonly current: ((index: number) => void) | null };
}) {
  const row = useRef<HTMLLIElement>(null);
  const [peeked, setPeeked] = useState(false);
  useEffect(() => {
    if (!now) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    row.current?.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
  }, [now]);
  const words = plainOf(line.en).split(" ").map((text, at) => (
    <Fragment key={at}>
      <span data-lit={at === word}>{text}</span>{" "}
    </Fragment>
  ));
  return (
    <li ref={row} data-now={now}>
      <button type="button" className="one" disabled={!canPlay} aria-label={`${index + 1}번째 문장 듣기`} onClick={() => play.current?.(index)}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M8 5v14l11-7z" />
        </svg>
      </button>
      <div>
        {line.role && <b className="role" data-role={line.role}>{ROLE_NAMES[line.role] ?? line.role}</b>}
        {english ? (
          <p className="en" lang="en">
            {words}
          </p>
        ) : (
          <button
            type="button" className="en" lang={peeked ? "en" : undefined} data-hidden={!peeked}
            aria-label={peeked ? undefined : `${index + 1}번째 문장 글 보기`} onClick={() => setPeeked(!peeked)}
          >
            {words}
          </button>
        )}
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
