"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { headwordStyle } from "@/app/headword";
import { Example } from "@/app/ja/example";
import { KanjiNames } from "@/app/ja/kanji-names";
import { Ruby } from "@/app/ja/ruby";
import { Tto, useShown } from "@/app/ttotto/line";
import type { Cue } from "@/app/ttotto/logic";
import { runNow } from "@/lib/quiz/review";
import { isHeard, NONE_TEXT, optionText, type Answer, type Question, type QuestionType, type Session } from "@/lib/quiz/session";
import { otherMeanings } from "@/lib/words/places";
import type { Word } from "@/lib/words/rules";
import { BOOK_NAMES } from "@/lib/words/view";
import { SpeakButton } from "./speak-button";

const LABELS: Record<QuestionType, string> = {
  en2ko: "알맞은 뜻 고르기",
  ko2en: "알맞은 단어 고르기",
  hear: "듣고 알맞은 뜻 고르기",
  type: "영어로 쓰기",
  ja_read: "알맞은 읽기 고르기",
  ja2ko: "알맞은 뜻 고르기",
  ko2ja: "알맞은 단어 고르기",
  ja_write: "알맞은 한자 고르기",
  ja_hear: "듣고 알맞은 뜻 고르기",
};

/** 카드에 크게 적는 글. clue는 답이 하나로 정해지게 함께 적는 뜻이다. */
function promptOf(type: QuestionType, { word, meaning, ja }: Word): { text: string; lang?: "en" | "ja"; clue?: string } {
  switch (type) {
    case "en2ko": case "hear": return { text: word, lang: "en" };
    // 읽는 방법이 여럿인 낱말은 뜻을 함께 적어야 어느 쪽을 묻는지 안다. 町는 뜻에 따라 まち나 ちょう다.
    case "ja_read": return { text: word, lang: "ja", clue: ja!.also.length > 0 ? meaning : undefined };
    case "ja2ko": case "ja_hear": return { text: word, lang: "ja" };
    // 소리가 같은 낱말이 많아 읽기만으로는 정해지지 않는다.
    case "ja_write": return { text: ja!.reading, lang: "ja", clue: meaning };
    default: return { text: meaning };
  }
}

/** 맞힌 카드에 덧붙일 것. 정답이 보기에 없었으면 그 답을, 일본어면 묻지 않은 읽기나 뜻도 적는다. */
export function noteOf({ type, word, isTrap }: Question): { text: string; lang?: "en" | "ja" }[] {
  const answer = { text: optionText(type, word), lang: langOf(type) };
  const { ja, meaning } = word;
  const rest = !ja ? [] : type === "ja_read"
    ? ja.also.length > 0 ? [] : [{ text: meaning }]
    : type === "ja_write" ? [] : [{ text: ja.reading, lang: "ja" as const }];
  return [...(isTrap ? [answer] : []), ...rest];
}

/** 보기에 적는 글의 언어 */
export function langOf(type: QuestionType): "en" | "ja" | undefined {
  if (type === "ko2en") return "en";
  return type === "ja_read" || type === "ko2ja" || type === "ja_write" ? "ja" : undefined;
}
/** quiz.css의 card-off와 card-back보다 조금 길다. */
const LEAVE_MS = 520;
/** 뒤에 겹쳐 보이는 카드의 수 */
const EDGES = 3;
/** 이만큼 이어서 맞히면 알려 준다. */
const RUN_SHOWN = 3;

interface Card {
  question: Question;
  /** 이 카드가 나올 때 또또가 하는 말. 글의 자리가 달라져 카드가 떠날 때까지 기억한다. */
  cue: Cue | null;
}

interface Left extends Card {
  answer: Answer;
}

/**
 * 단어 카드 묶음 (명세서 11장). 맞힌 카드는 묶음에서 빠져나가고, 틀린 카드는 뒤집혀
 * 답을 보여 준 뒤 묶음 속으로 다시 들어간다.
 */
export function Deck({ session, reason, cue }: { session: Session; reason: string | null; cue: Cue | null }) {
  const { phase, answers, queue } = session;
  const question = session.question!;
  const shown = useShown(cue);
  const [top, setTop] = useState<Card>({ question, cue: shown });
  /** 방금 넘긴 카드. 다음 문제를 막지 않게 새 카드 위에서 따로 움직인다. */
  const [left, setLeft] = useState<Left | null>(null);
  if (top.question.number !== question.number) {
    setTop({ question, cue: shown });
    setLeft({ ...top, answer: answers[top.question.number - 1] });
  }
  useEffect(() => {
    if (!left) return;
    const timer = setTimeout(() => setLeft(null), LEAVE_MS);
    return () => clearTimeout(timer);
  }, [left]);

  const flipped = phase === "wrong";
  // 몇 문제 뒤인지는 적지 않는다. 그 사이에 다른 단어를 틀리면 자리가 밀린다.
  const next = queue[0]?.word.word_id === question.word.word_id;
  const run = runNow(session);
  return (
    <div className="deck">
      {Array.from({ length: Math.min(EDGES, queue.length) }, (_, index) => (
        <i key={index} className="edge" style={{ "--depth": index + 1 } as CSSProperties} />
      ))}
      <div key={question.number} className="card" data-flipped={flipped}>
        <Front question={question} cue={top.cue} hidden={flipped} right={phase === "right"} />
        {flipped && (
          <Back
            id="wrong-answer"
            question={question}
            cue={shown}
            userAnswer={answers.at(-1)?.user_answer ?? ""}
            reason={reason}
            again={next ? "바로 다음에 또 나와요" : "몇 문제 뒤에 또 나와요"}
          />
        )}
      </div>
      {left && (
        <div
          key={`left-${left.question.number}`}
          className="card leaving"
          data-flipped={!left.answer.correct}
          aria-hidden="true"
          inert
        >
          {left.answer.correct ? (
            <Front question={left.question} cue={left.cue} right still />
          ) : (
            <Back question={left.question} userAnswer={left.answer.user_answer} reason={null} again={null} still />
          )}
        </div>
      )}
      {run >= RUN_SHOWN && (
        <p key={`run-${run}`} className="run">
          <b>{run}</b>번 이어서 정답
        </p>
      )}
    </div>
  );
}

function Front({
  question, cue, hidden = false, right = false, still = false,
}: Card & {
  hidden?: boolean;
  right?: boolean;
  /** 빠져나가는 카드. 초점을 받지 않고 동그라미를 다시 그리지 않는다. */
  still?: boolean;
}) {
  const { word, type, again, isNew, isCheck } = question;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // 쓰기는 입력 칸이 초점을 받는다.
    if (!still && type !== "type") heading.current?.focus();
  }, [still, type]);
  const { text, lang, clue } = promptOf(type, word);
  // 듣는 문제는 답하기 전에 글을 보여 주지 않는다.
  const heard = isHeard(type) && !right;
  const notes = right ? noteOf(question) : [];
  const flag = again ? (
    <strong className="flag">또 나왔어요</strong>
  ) : isNew ? (
    <strong className="flag" data-new="true">처음 보는 단어</strong>
  ) : isCheck ? (
    <strong className="flag" data-new="true">외웠는지 확인</strong>
  ) : null;
  return (
    <div className="face front" data-scene={cue !== null} inert={hidden}>
      {!cue && flag}
      <p className="kind">{LABELS[type]}</p>
      {heard ? (
        <>
          <h1 ref={heading} tabIndex={-1} className="hidden">소리를 듣고 뜻을 고르세요</h1>
          <SpeakButton word={word} className="speak-again" />
        </>
      ) : (
        <h1 ref={heading} tabIndex={-1} lang={lang} style={headwordStyle(text)}>
          {text}
        </h1>
      )}
      {!heard && clue && <p className="clue">{clue}</p>}
      {notes.length > 0 ? (
        <p className="gloss">
          {notes.map((note) => (
            <span key={note.text} lang={note.lang}>{note.text}</span>
          ))}
        </p>
      ) : (
        !heard && <p className="pos">{word.pos}</p>
      )}
      {!still && cue && <Tto cue={cue} slot="card" fallback={flag} />}
      {right && <Circle still={still} />}
    </div>
  );
}

/** 동그라미 그림에서 선의 안쪽이 차지하는 비율 */
const INSIDE = 0.84;

/** 채점할 때 색연필로 치는 동그라미. 끝이 처음과 어긋나게 겹쳐 손으로 그린 것처럼 보인다. */
function Circle({ still }: { still: boolean }) {
  const circle = useRef<SVGSVGElement>(null);
  // 단어의 길이가 제각각이라 글의 크기를 재서 두른다. 선이 글자를 지나지 않아야 한다.
  useLayoutEffect(() => {
    const { style, parentElement } = circle.current!;
    const face = parentElement!;
    const heading = face.querySelector("h1")!;
    const sizeOf = (element: Element) => {
      const text = document.createRange();
      text.selectNodeContents(element);
      return text.getBoundingClientRect();
    };
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const { width, height } = sizeOf(heading);
    // 그림이 있으면 글이 카드의 가운데에 있지 않다. 카드가 기울거나 줄어든 채로 떠나도 맞게 카드 안의 자리로 잰다.
    const middle = heading.offsetTop + heading.offsetHeight / 2;
    let [wide, tall] = [Math.max(12.5 * rem, width * 1.28 + 3 * rem), height * 1.25 + 6 * rem];
    // 위의 묻는 말과 아래의 답도 안에 든다. 타원은 위아래로 갈수록 좁아서, 글이 놓인 높이에서의 너비로 따진다.
    for (const line of face.querySelectorAll<HTMLElement>(":scope > .kind, :scope > .pos, :scope > .gloss, :scope > .clue")) {
      const far = Math.max(middle - line.offsetTop, line.offsetTop + line.offsetHeight - middle);
      const half = sizeOf(line).width / 2 + 0.5 * rem;
      const most = (face.clientWidth * INSIDE) / 2;
      tall = Math.max(tall, (2 * far) / INSIDE / Math.sqrt(1 - Math.min(half / most, 0.85) ** 2));
      wide = Math.max(wide, (2 * half) / INSIDE / Math.sqrt(1 - ((2 * far) / (tall * INSIDE)) ** 2));
    }
    Object.assign(style, { top: `${middle}px`, width: `${wide}px`, height: `${tall}px` });
  }, []);
  return (
    <svg ref={circle} className="graded" data-still={still} viewBox="0 0 200 120" preserveAspectRatio="none" aria-hidden="true">
      <path
        pathLength={1}
        d="M118 9C70 2 14 22 11 62c-3 36 46 52 94 50 50-2 86-24 84-58C187 22 138 6 84 13"
      />
    </svg>
  );
}

function Back({
  id, cue = null, question: { word, type, options, isNew, isTrap }, userAnswer, reason, again, still = false,
}: {
  id?: string;
  cue?: Cue | null;
  question: Question;
  userAnswer: string;
  reason: string | null;
  again: string | null;
  /** 묶음 속으로 들어가는 카드 */
  still?: boolean;
}) {
  const picked = options.find((option) => optionText(type, option) === userAnswer);
  return (
    <div className="face reverse" data-scene={cue !== null}>
      {again && <strong className="flag">{again}</strong>}
      <div id={id}>
        {/* 처음 본 단어를 모르는 것은 틀린 것이 아니라 배우는 것이다. */}
        <p className="kind" data-new={isNew}>{isNew ? "새 단어" : "정답"}</p>
        <p className="headword" lang={word.ja ? "ja" : "en"} style={headwordStyle(word.word)}>
          <Ruby word={word} />
        </p>
        <p className="gloss">
          {word.meaning} <small>{word.pos}</small>
        </p>
        {!still && <SpeakButton word={word} />}
        {word.ja && <KanjiNames word={word.word} />}
        {word.ja && <Example word={word} />}
        {otherMeanings(word).map(({ book, meaning }) => (
          <p key={meaning} className="also">
            {BOOK_NAMES[book]}: {meaning}
          </p>
        ))}
        <dl>
          {picked && (
            <div>
              <dt>고른 답</dt>
              <dd>
                {type === "ja_read" ? (
                  <b lang="ja">{userAnswer}</b>
                ) : (
                  <>
                    <b lang={picked.ja ? "ja" : "en"}>{picked.word}</b> {picked.meaning}
                  </>
                )}
              </dd>
            </div>
          )}
          {userAnswer === NONE_TEXT && (
            <div>
              <dt>고른 답</dt>
              <dd>{NONE_TEXT}</dd>
            </div>
          )}
          {isTrap && (
            <div>
              <dt>보기</dt>
              <dd>정답이 없었어요</dd>
            </div>
          )}
          {type === "type" && userAnswer && (
            <div>
              <dt>쓴 답</dt>
              <dd lang="en">{userAnswer}</dd>
            </div>
          )}
          {/* 정답이 없었다는 말이 먼저다. 줄이 늘어 카드가 커지지 않게 까닭은 뺀다. */}
          {reason && !isNew && !isTrap && (
            <div>
              <dt>나온 까닭</dt>
              <dd>{reason}</dd>
            </div>
          )}
        </dl>
      </div>
      {cue && <Tto cue={cue} slot="back" />}
    </div>
  );
}
