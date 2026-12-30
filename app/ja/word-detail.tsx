"use client";

import { useMemo } from "react";
import { SpeakButton } from "@/app/quiz/speak-button";
import { useStudy, useToday } from "@/app/study";
import { LoadStatus } from "@/app/words/load-status";
import { BackToList, PaneTitle } from "@/app/words/pane-heading";
import { ShallowLink } from "@/app/words/shallow-link";
import { useWords } from "@/app/words/words-context";
import { dayName } from "@/lib/japanese/calendar";
import { DECK_NAMES, kanjiIn } from "@/lib/japanese/rules";
import type { Word } from "@/lib/words/rules";
import { Example } from "./example";
import { useJapanese } from "./japanese-context";
import { JAPANESE_LIST, KanjiLinks, pathOf } from "./links";
import { progressOf } from "./progress";
import { Ruby } from "./ruby";

/** 단어 하나. JLPT 단어장에는 한자가 없는 단어도 있어 한자와 따로 연다. */
export function WordDetail({ id }: { id: string }) {
  const { data } = useWords();
  const { byKanji, days } = useJapanese();
  const { history } = useStudy();
  const today = useToday();
  const at = useMemo(() => data?.words.findIndex(({ word_id }) => word_id === id) ?? -1, [data, id]);
  const word = data?.words[at];
  if (!data || !word) {
    return (
      <div className="detail">
        <BackToList href={JAPANESE_LIST} />
        {data ? (
          <>
            <PaneTitle>단어를 찾을 수 없어요</PaneTitle>
            <p className="status">시트에서 지웠거나 번호가 바뀌었어요.</p>
          </>
        ) : <LoadStatus />}
      </div>
    );
  }
  const { jlpt, example } = word.ja!;
  const known = kanjiIn(word.word).flatMap((each) => byKanji.get(each) ?? []);
  // 같은 날의 단어끼리만 넘긴다.
  const beside = (index: number) => {
    const next = data.words[index];
    return word.day > 0 && next?.day === word.day ? next : undefined;
  };
  return (
    <div className="detail">
      <BackToList href={JAPANESE_LIST} />
      <div className="flash">
        <PaneTitle className="word-head" lang="ja"><Ruby word={word} /></PaneTitle>
        <p className="gloss">{word.meaning}</p>
        <p className="hint">{[word.pos, jlpt && `JLPT ${DECK_NAMES[jlpt.level]}`].filter(Boolean).join(", ")}</p>
        <SpeakButton word={word} />
      </div>
      {word.memo && <p className="hint" lang="ja">{word.memo}</p>}
      {example && (
        <section>
          <h3>예문</h3>
          <Example word={word} className="panel" />
        </section>
      )}
      {known.length > 0 && (
        <section>
          <h3>이 단어의 한자</h3>
          <KanjiLinks kanji={known} />
        </section>
      )}
      <section>
        <h3>내 기록</h3>
        <p className="panel">{progressOf(history.get(word.word_id), today)}</p>
      </section>
      <nav className="neighbors" aria-label="앞뒤 단어">
        <Neighbor word={beside(at - 1)} label="앞" />
        <span>{days[word.day - 1] && dayName(days[word.day - 1])}</span>
        <Neighbor word={beside(at + 1)} label="뒤" />
      </nav>
    </div>
  );
}

const Neighbor = ({ word, label }: { word: Word | undefined; label: string }) =>
  word ? (
    <ShallowLink className="button" href={pathOf(word.word_id)} aria-label={`${label} 단어 ${word.word}`}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d={label === "앞" ? "M14 6l-6 6 6 6" : "M10 6l6 6-6 6"} /></svg>
    </ShallowLink>
  ) : <i />;
