"use client";

import { useEffect, useRef, useState } from "react";
import { Tto } from "@/app/ttotto/line";
import type { Cue } from "@/app/ttotto/logic";
import { useWords } from "@/app/words/words-context";
import { GOAL_SECONDS } from "@/lib/practice/config";
import { CAUSES, type Cause } from "@/lib/practice/history";
import { LESSONS } from "@/lib/practice/lessons";
import type { WordFinder } from "@/lib/practice/link";
import { KIND_NAMES, LETTERS, sourceOf, type Kind, type Question } from "@/lib/practice/rules";
import { isKnown, type PracticeAnswer } from "@/lib/practice/session";
import { toNewWord } from "@/lib/practice/terms";
import { createWord, findCreated } from "@/lib/words/client";
import { InputError } from "@/lib/words/input";
import type { NewWord } from "@/lib/words/rules";

/** 답한 뒤에 보여 주는 해설지. 맞혔어도 까닭이 맞았는지 볼 수 있게 늘 보인다. */
export function Explanation({
  question, result, cue, find, isFirstMiss, onCause,
}: {
  question: Question;
  result: PracticeAnswer;
  cue: Cue | null;
  find: WordFinder;
  /** 이번 시험에서 이 유형을 처음 틀렸는가 */
  isFirstMiss: boolean;
  onCause: (cause: Cause) => void;
}) {
  const { ko, note, terms, options, answer, question_id, kind } = question;
  const seconds = Math.max(1, Math.round(result.ms / 1000));
  const goal = GOAL_SECONDS[kind];
  const line = useReveal();
  // 해설이 없는 교재는 단어장에 있는 보기의 뜻을 대신 보여 준다.
  const found = note ? [] : options.flatMap((option, at) => {
    const word = find(option);
    return word ? [{ word, isAnswer: at === answer }] : [];
  });
  // specialize와 specializing처럼 같은 단어인 보기는 한 번만 적는다.
  const meanings = found.filter(
    ({ word }, index) => found.findIndex((each) => each.word.word_id === word.word_id) === index,
  );
  return (
    <section className="explanation" aria-label="해설">
      <div>
        <Tto cue={cue} slot="note" />
        <p ref={line} className="outcome" role="status" data-correct={result.correct}>
          <b>{result.correct ? "정답이에요" : `정답은 (${LETTERS[answer]})예요`}</b>
          <span data-slow={seconds > goal}>
            {seconds}초 걸림, 목표 {goal}초
          </span>
        </p>
        {!isKnown(result) && (
          <div className="causes" role="group" aria-label={result.correct ? "찍은 까닭" : "틀린 까닭"}>
            {(Object.keys(CAUSES) as Cause[]).map((cause) => (
              <button key={cause} type="button" aria-pressed={result.cause === cause} onClick={() => onCause(cause)}>
                {CAUSES[cause]}
              </button>
            ))}
          </div>
        )}
        {ko && (
          <>
            <h2>해석</h2>
            <p>{ko}</p>
          </>
        )}
        {note && (
          <>
            <h2>해설</h2>
            <p>{note}</p>
          </>
        )}
        <Steps kind={kind} startsOpen={!isKnown(result) && isFirstMiss} />
        {meanings.length > 0 && (
          <>
            <h2>단어장에 있는 보기</h2>
            <ul className="terms">
              {meanings.map(({ word: { word_id, word, meaning }, isAnswer }) => (
                <li key={word_id} data-key={isAnswer}>
                  <b lang="en">{word}</b>
                  <span>{meaning}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        {!ko && !note && meanings.length === 0 && <p>이 문제에는 해설이 없어요.</p>}
        {terms.length > 0 && (
          <>
            <h2>어휘</h2>
            <ul className="terms">
              {terms.map((term) => (
                <li key={term.text} data-key={term.isKey}>
                  <b lang="en">{term.text}</b>
                  <span>{term.meaning}</span>
                  <AddTerm values={toNewWord(term, question)} known={find(term.text) !== null} />
                </li>
              ))}
            </ul>
          </>
        )}
        <p className="source">{sourceOf(question_id)}</p>
      </div>
    </section>
  );
}

/** 유형마다 푸는 순서. 틀렸을 때만 펼쳐 둔다. */
export function Steps({ kind, startsOpen }: { kind: Kind; startsOpen: boolean }) {
  const { steps, trap } = LESSONS[kind];
  return (
    <details className="steps" open={startsOpen}>
      <summary>{KIND_NAMES[kind]} 문제를 푸는 순서</summary>
      <ol>
        {steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <p>
        <b>함정</b> {trap}
      </p>
    </details>
  );
}

/** 펼치는 움직임(practice.css)이 끝난 뒤 */
const OPENED_MS = 360;

/** 지문이 길어 해설이 화면 밖에 있으면 채점한 줄이 보일 때까지만 올린다. */
function useReveal() {
  const line = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const timer = setTimeout(() => {
      const hidden = line.current!.getBoundingClientRect().bottom - window.innerHeight * 0.75;
      if (hidden <= 0) return;
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      line.current!.closest("main")!.scrollBy({ top: hidden, behavior: calm ? "auto" : "smooth" });
    }, OPENED_MS);
    return () => clearTimeout(timer);
  }, []);
  return line;
}

type Adding = "idle" | "busy" | "added" | "failed" | "unknown" | "signed_out";
const LABELS: Record<Exclude<Adding, "added">, string> = {
  idle: "담기",
  busy: "담는 중",
  failed: "다시 담기",
  unknown: "확인하기",
  signed_out: "로그인 만료",
};

/** 해설의 어휘를 내 단어장에 넣는다. 이미 단어장에 있으면 넣을 수 없다. */
export function AddTerm({ values, known }: { values: NewWord; known: boolean }) {
  const { data, offline, put, refresh } = useWords();
  const [state, setState] = useState<Adding>("idle");
  /** 저장됐는지 모를 때 비교할, 보내기 전의 단어 */
  const [before, setBefore] = useState<ReadonlySet<string>>(new Set());
  if (state === "added") return <small role="status">담았어요</small>;
  if (known && state === "idle") return <small>단어장에 있음</small>;
  if (!data || offline) return null;

  async function add() {
    const ids = new Set(data!.words.map(({ word_id }) => word_id));
    setBefore(ids);
    setState("busy");
    try {
      const saved = await createWord(values);
      if (saved.kind === "saved") {
        put(saved.word);
        setState("added");
      } else setState(saved.kind === "unknown" || saved.kind === "signed_out" ? saved.kind : "failed");
    } catch (error) {
      if (!(error instanceof InputError)) throw error;
      setState("failed");
    }
  }
  /** 다시 보내면 겹칠 수 있어, 먼저 단어장을 새로 읽어 들어갔는지 본다. */
  async function check() {
    setState("busy");
    const read = await refresh();
    if (!("words" in read)) return setState("unknown");
    setState(findCreated(read.words, before, values) ? "added" : "failed");
  }
  return (
    <button
      type="button"
      disabled={state === "busy" || state === "signed_out"}
      aria-label={`${values.word} ${LABELS[state]}`}
      onClick={() => void (state === "unknown" ? check() : add())}
    >
      {LABELS[state]}
    </button>
  );
}
