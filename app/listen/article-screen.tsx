"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Fold } from "@/app/fold";
import { usePractice } from "@/app/practice";
import { AddTerm } from "@/app/quiz/practice/explanation";
import { useRecords } from "@/app/records";
import { useStageThemeColor } from "@/app/theme-color";
import { ShallowLink } from "@/app/words/shallow-link";
import { useWords } from "@/app/words/words-context";
import { clock } from "@/lib/clock";
import { heardIdsOf, itemsOf, subjectOf } from "@/lib/listening/heard";
import { blanksOf, lastToHear, toeicPartOf, type Article, type Line, type ToeicPart } from "@/lib/listening/rules";
import {
  startDictation, toDictationEntry, type Dictation, type DictationAnswer,
} from "@/lib/listening/session";
import { deviceOf, type Run } from "@/lib/logs/entry";
import { holdLock, QUIZ_LOCK } from "@/lib/offline/pages";
import { createWordFinder } from "@/lib/practice/link";
import { guessPos } from "@/lib/practice/terms";
import { createRandom } from "@/lib/quiz/random";
import { DictationResult, DictationRound } from "./dictation";
import { HeardScreen } from "./heard-round";
import { ListenProblem } from "./listen-problem";
import { Script } from "./script";
import { Switch, useKeptSwitch } from "./switch";
import { TalkSet } from "./talk-set";
import type { Listening } from "./use-listening";
import { usePlayer, usePlaying } from "./use-player";

const RATES = [0.7, 0.85, 1];

/** 파트마다 점수가 오르는 공부 방법 */
const GUIDES: Record<ToeicPart, readonly string[]> = {
  1: [
    "음원에는 사진이 없어서, 문장을 하나씩 듣고 뜻을 골라요. 사람과 물건은 같고 동작만 다른 보기가 나와요.",
    "be동사 뒤의 동사에 집중하세요. 특히 is being p.p.(되고 있다)와 has been p.p.(되어 있다)를 가려 들어요.",
  ],
  2: [
    "실제 시험처럼 글 없이 듣고 A, B, C에서 골라요.",
    "질문의 첫 세 낱말을 놓치지 마세요. 질문에 나온 낱말이나 비슷한 소리가 다시 들리는 보기는 대개 함정이에요.",
  ],
  3: [
    "문제를 먼저 읽고, 들으면서 답을 골라요.",
    "채점하면 답을 알려 준 문장을 다시 들을 수 있어요. 대화의 말이 보기에서 어떻게 바뀌었는지 보세요.",
    "음원에는 보기가 없어서, 보기와 표는 대본에 맞춰 새로 만들었어요. 교재의 보기와 달라요.",
  ],
  4: [
    "문제를 먼저 읽고, 들으면서 답을 골라요.",
    "첫 두 문장에서 누가 누구에게 왜 말하는지 잡고, 채점한 뒤 답을 알려 준 문장을 다시 들으세요.",
    "음원에는 보기가 없어서, 보기와 표는 대본에 맞춰 새로 만들었어요. 교재의 보기와 달라요.",
  ],
};

export function ArticleScreen({
  article, next, book: volume, audioOf,
}: {
  article: Article;
  /** 이어서 볼 편 */
  next: Article | null;
  /** 같은 책의 편들. 짧은 편의 빈칸 보기를 여기서 채운다. */
  book: readonly Article[];
  audioOf: Listening["audioOf"];
}) {
  const { lines, title, terms, book, no, unit } = article;
  const part = toeicPartOf(article);
  const ids = useMemo(() => heardIdsOf(article), [article]);
  const hasQuiz = ids.length > 0;
  const { player, problem, retry } = usePlayer(article, audioOf);
  const { recorder } = useRecords();
  const { listened, heard } = usePractice();
  const [view, setView] = useState<"quiz" | "script">(hasQuiz ? "quiz" : "script");
  const [quizzing, setQuizzing] = useState(false);
  const [rate, setRate] = useState(1);
  const [shadow, setShadow] = useState(false);
  const [english, setEnglish] = useKeptSwitch("english", true);
  const [korean, setKorean] = useKeptSwitch("korean", false);
  const [round, setRound] = useState<Dictation | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const playing = usePlaying(player);
  useStageThemeColor();

  const solving = round !== null && round.phase !== "done";
  // 빈칸을 풀 때 천천히 들었더라도 본문으로 돌아오면 고른 속도로 돌려놓는다.
  useEffect(() => {
    if (!solving) player?.setRate(rate);
  }, [solving, player, rate]);
  // 푸는 동안에는 다른 창에서도 새 버전으로 바꾸지 않게 하고, 끝나면 모아 둔 답을 올린다.
  useEffect(() => {
    if (!solving) return;
    const release = holdLock(QUIZ_LOCK);
    return () => {
      release();
      void recorder?.sync();
    };
  }, [solving, recorder]);

  const start = (asked: readonly Line[]) => {
    player?.stop();
    setRun({ session_id: crypto.randomUUID(), scope: "range", device: deviceOf(navigator.userAgent) });
    setRound(startDictation(asked));
  };
  const onAnswer = useCallback(
    (answer: DictationAnswer) => recorder?.record(toDictationEntry(answer, run!, clock.now(), crypto.randomUUID())),
    [recorder, run],
  );
  const quit = () => {
    player?.stop();
    setRound(null);
  };

  if (quizzing && (part === 1 || part === 2)) {
    return (
      <HeardScreen
        items={itemsOf(article, createRandom(crypto.getRandomValues(new Uint32Array(1))[0]))} audioOf={audioOf}
        onClose={() => setQuizzing(false)}
      />
    );
  }
  if (quizzing && player && (part === 3 || part === 4)) {
    return (
      <TalkSet
        article={article} part={part} player={player} onClose={() => setQuizzing(false)}
        onScript={() => {
          setQuizzing(false);
          setView("script");
        }}
      />
    );
  }
  if (round && solving && player) {
    return (
      <DictationRound
        round={round} article={article} book={volume} player={player} onChange={setRound} onAnswer={onAnswer} onQuit={quit}
      />
    );
  }
  if (round?.phase === "done") return <DictationResult round={round} onAgain={() => start(lines)} onClose={quit} />;

  const asked = lines.filter(({ en }) => blanksOf(en).length > 0);
  const wrong = asked.filter(({ line_id }) => listened.get(line_id)?.retry);
  const tried = ids.filter((id) => heard.has(id));
  const missed = tried.filter((id) => heard.get(id)?.retry);
  const isQuiz = view === "quiz" && part !== null;
  return (
    <main className="article-screen">
      <header>
        <ShallowLink className="back" href="/listen">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M14 6l-6 6 6 6" />
          </svg>
          목록
        </ShallowLink>
        <h1 lang={unit ? undefined : "en"}>{title}</h1>
        <p>{[unit.split(" / ").at(-1), subjectOf(article, heard)].filter(Boolean).join(", ")}</p>
        {hasQuiz && (
          <div className="picks views" role="group" aria-label="공부 방법">
            {([["quiz", "문제 풀기"], ["script", "대본 듣기"]] as const).map(([value, label]) => (
              <button
                key={value} type="button" aria-pressed={view === value}
                onClick={() => {
                  player?.stop();
                  setView(value);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {!isQuiz && asked.length > 0 && <div className="actions">
          <button type="button" disabled={!player || !recorder} onClick={() => start(lines)}>
            빈칸 {asked.length}문장 풀기
          </button>
          {wrong.length > 0 && (
            <button type="button" disabled={!player || !recorder} onClick={() => start(wrong)}>
              틀린 {wrong.length}문장만
            </button>
          )}
        </div>}
      </header>
      {problem && (
        <>
          <ListenProblem problem={problem} hasOld={false} />
          <button type="button" onClick={retry}>
            음원 다시 받기
          </button>
        </>
      )}
      {isQuiz && (
        <section className="guide" aria-label="푸는 방법">
          <p>
            <b>Part {part}</b> {ids.length}문제
            {tried.length > 0 && ` 중 ${tried.length}문제를 풀었어요`}
            {missed.length > 0 && <em>, 다시 풀 문제 {missed.length}개</em>}
          </p>
          <ul>
            {GUIDES[part].map((each) => (
              <li key={each}>{each}</li>
            ))}
          </ul>
        </section>
      )}
      {!isQuiz && <>
      {!english && <p className="hint">막대를 누르면 그 문장만 보여요.</p>}
      <Script
        lines={lines} playing={playing} english={english} korean={korean}
        onPlay={player && ((index) => void player.play(index, index, shadow))}
      />
      {terms.length > 0 && <Terms terms={terms} source={unit ? `${unit.replace(" / ", " ")} ${title}` : `CNN News Light ${book} ${no}편`} />}
      </>}
      {next && (
        <ShallowLink className="next-article" href={`/listen/${next.id}`}>
          <small>다음</small>
          <span lang={next.unit ? undefined : "en"}>{next.title}</span>
        </ShallowLink>
      )}
      {isQuiz ? (
        <footer>
          <button type="button" className="primary start" disabled={!player || !recorder} onClick={() => setQuizzing(true)}>
            {player || problem ? (tried.length === ids.length ? "처음부터 다시 풀기" : `${ids.length}문제 풀기`) : "음원을 받는 중이에요…"}
          </button>
        </footer>
      ) : <footer>
        <div className="controls">
          <Switch label="영어 자막" on={english} onChange={setEnglish} />
          <Switch label="해석" on={korean} onChange={setKorean} />
          <div className="picks" role="group" aria-label="속도">
            {RATES.map((each) => (
              <button key={each} type="button" aria-pressed={rate === each} onClick={() => setRate(each)}>
                {each === 1 ? "1배속" : each}
              </button>
            ))}
          </div>
          <div className="picks" role="group" aria-label="듣는 방법">
            {([[false, "이어 듣기"], [true, "따라 말하기"]] as const).map(([value, label]) => (
              <button
                key={label} type="button" aria-pressed={shadow === value}
                onClick={() => {
                  player?.stop();
                  setShadow(value);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <button
          type="button" className="primary start" disabled={!player}
          onClick={() => (playing.playing ? player?.stop() : void player?.play(0, lastToHear(article), shadow))}
        >
          {playing.playing ? "멈추기" : player || problem ? "전체 듣기" : "음원을 받는 중이에요…"}
        </button>
      </footer>}
    </main>
  );
}

/** 교재에 실린 어휘. 모르는 것은 내 단어장에 담는다. */
function Terms({ terms, source }: { terms: Article["terms"]; source: string }) {
  const { data } = useWords();
  const find = useMemo(() => createWordFinder(data?.words ?? []), [data]);
  return (
    <Fold id="listen.terms" title={`어휘와 표현 ${terms.length}개`} startsOpen={false} className="article-terms">
      <ul className="terms">
        {terms.map((term) => (
          <li key={term.text} data-key={term.isKey}>
            <b lang="en">{term.text}</b>
            <span>{term.meaning}</span>
            <AddTerm
              known={find(term.text) !== null}
              values={{ word: term.text, pos: guessPos(term), meaning: term.meaning, topic: "듣기", memo: source }}
            />
          </li>
        ))}
      </ul>
    </Fold>
  );
}
