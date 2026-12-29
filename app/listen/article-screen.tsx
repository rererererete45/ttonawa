"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Fold } from "@/app/fold";
import { usePractice } from "@/app/practice";
import { AddTerm } from "@/app/quiz/practice/explanation";
import { useRecords } from "@/app/records";
import { useStageThemeColor } from "@/app/theme-color";
import { ShallowLink } from "@/app/words/shallow-link";
import { useWords } from "@/app/words/words-context";
import { clock } from "@/lib/clock";
import { blanksOf, type Article, type Line } from "@/lib/listening/rules";
import { Player, SILENT, type Playing } from "@/lib/listening/player";
import {
  startDictation, toDictationEntry, type Dictation, type DictationAnswer,
} from "@/lib/listening/session";
import { deviceOf, type Run } from "@/lib/logs/entry";
import { holdLock, QUIZ_LOCK } from "@/lib/offline/pages";
import { createWordFinder } from "@/lib/practice/link";
import { guessPos } from "@/lib/practice/terms";
import { DictationResult, DictationRound } from "./dictation";
import { ListenProblem } from "./listen-panes";
import { Script } from "./script";
import { Switch, useKeptSwitch } from "./switch";
import type { Listening, Problem } from "./use-listening";

const RATES = [0.7, 0.85, 1];
const nothing = () => () => undefined;
const silent = () => SILENT;

/** 음원을 받아 틀 준비를 한다. */
function usePlayer(article: Article, audioOf: Listening["audioOf"]) {
  const [player, setPlayer] = useState<Player | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let opened: Player | null = null;
    let closed = false;
    void audioOf(article.id).then((audio) => {
      if (closed) return;
      if (!(audio instanceof Blob)) return setProblem(audio);
      const next = new Player(audio, article.lines);
      opened = next;
      setPlayer(next);
      // 잠금 화면에 무엇을 듣는지 적는다.
      if ("mediaSession" in navigator) {
        navigator.mediaSession.metadata = new MediaMetadata({ title: article.title, artist: `CNN News Light ${article.book}` });
        navigator.mediaSession.setActionHandler("pause", () => next.stop());
        navigator.mediaSession.setActionHandler("play", () => void next.resume());
      }
    });
    return () => {
      closed = true;
      opened?.close();
      if (opened && "mediaSession" in navigator) {
        navigator.mediaSession.metadata = null;
        navigator.mediaSession.setActionHandler("pause", null);
        navigator.mediaSession.setActionHandler("play", null);
      }
      setPlayer(null);
    };
  }, [article, audioOf, attempt]);
  const retry = useCallback(() => {
    setProblem(null);
    setAttempt((before) => before + 1);
  }, []);
  return { player, problem, retry };
}

export const usePlaying = (player: Player | null): Playing =>
  useSyncExternalStore(player?.subscribe ?? nothing, player?.snapshot ?? silent, silent);

export function ArticleScreen({ article, audioOf }: { article: Article; audioOf: Listening["audioOf"] }) {
  const { lines, title, title_ko, terms, book, no } = article;
  const { player, problem, retry } = usePlayer(article, audioOf);
  const { recorder } = useRecords();
  const { listened } = usePractice();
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

  if (round && solving && player) {
    return (
      <DictationRound
        round={round} article={article} player={player} onChange={setRound} onAnswer={onAnswer} onQuit={quit}
      />
    );
  }
  if (round?.phase === "done") return <DictationResult round={round} onAgain={() => start(lines)} onClose={quit} />;

  const asked = lines.filter(({ en }) => blanksOf(en).length > 0);
  const wrong = asked.filter(({ line_id }) => listened.get(line_id)?.retry);
  return (
    <main className="article-screen">
      <header>
        <ShallowLink className="back" href="/listen">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M14 6l-6 6 6 6" />
          </svg>
          목록
        </ShallowLink>
        <h1 lang="en">{title}</h1>
        <p>{title_ko}</p>
        <div className="actions">
          <button type="button" disabled={!player || !recorder} onClick={() => start(lines)}>
            빈칸 {asked.length}문장 풀기
          </button>
          {wrong.length > 0 && (
            <button type="button" disabled={!player || !recorder} onClick={() => start(wrong)}>
              틀린 {wrong.length}문장만
            </button>
          )}
        </div>
      </header>
      {problem && (
        <>
          <ListenProblem problem={problem} hasOld={false} />
          <button type="button" onClick={retry}>
            음원 다시 받기
          </button>
        </>
      )}
      {!english && <p className="hint">막대를 누르면 그 문장만 보여요.</p>}
      <Script
        lines={lines} playing={playing} english={english} korean={korean}
        onPlay={player && ((index) => void player.play(index, index, shadow))}
      />
      {terms.length > 0 && <Terms terms={terms} source={`CNN News Light ${book} ${no}편`} />}
      <footer>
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
          onClick={() => (playing.playing ? player?.stop() : void player?.play(0, lines.length - 1, shadow))}
        >
          {playing.playing ? "멈추기" : player || problem ? "전체 듣기" : "음원을 받는 중이에요…"}
        </button>
      </footer>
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
