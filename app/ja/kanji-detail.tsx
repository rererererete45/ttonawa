"use client";

import { useMemo } from "react";
import { SpeakButton } from "@/app/quiz/speak-button";
import { useStudy, useToday } from "@/app/study";
import { LoadStatus } from "@/app/words/load-status";
import { BackToList, PaneTitle } from "@/app/words/pane-heading";
import { ShallowLink } from "@/app/words/shallow-link";
import { useWords } from "@/app/words/words-context";
import { dayName } from "@/lib/japanese/calendar";
import { alsoIn } from "@/lib/japanese/search";
import type { Kanji } from "@/lib/japanese/rules";
import type { Word } from "@/lib/words/rules";
import { useJapanese } from "./japanese-context";
import { JAPANESE_LIST, KanjiLinks, pathOf } from "./links";
import { progressOf } from "./progress";
import { Ruby } from "./ruby";

/** 다른 한자로 배우는 단어는 이만큼만 보인다. */
const ALSO_MOST = 8;

export function KanjiDetail({ kanji }: { kanji: string }) {
  const { data } = useWords();
  const { byKanji, days, kanji: all } = useJapanese();
  const known = byKanji.get(kanji);
  const own = useMemo(() => data?.words.filter(({ ja, archived }) => ja!.kanji === kanji && !archived) ?? [], [data, kanji]);
  const others = useMemo(() => alsoIn(data?.words ?? [], kanji), [data, kanji]);
  if (!data || !known) {
    return (
      <div className="detail">
        <BackToList href={JAPANESE_LIST} />
        {data ? (
          <>
            <PaneTitle>한자를 찾을 수 없어요</PaneTitle>
            <p className="status">상용한자 2,136개에 없는 글자예요.</p>
          </>
        ) : <LoadStatus />}
      </div>
    );
  }
  const at = all.indexOf(known);
  const alike = [...known.alike].flatMap((each) => byKanji.get(each) ?? []);
  return (
    <div className="detail">
      <BackToList href={JAPANESE_LIST} />
      <div className="flash">
        <PaneTitle className="kanji-head" lang="ja">{kanji}</PaneTitle>
        <p className="gloss">{known.hun} {known.eum}</p>
        <dl className="readings">
          {known.on && <div><dt>음독</dt><dd lang="ja">{known.on}</dd></div>}
          {known.kun && <div><dt>훈독</dt><dd lang="ja">{known.kun}</dd></div>}
        </dl>
      </div>
      {known.note && <p className="hint">{known.note}</p>}
      <WordRows title="이 한자로 외우는 단어" words={own} />
      {others.length > 0 && <WordRows title="이 한자가 든 다른 단어" words={others.slice(0, ALSO_MOST)} />}
      {alike.length > 0 && (
        <section aria-labelledby="alike-title">
          <h3 id="alike-title">모양이 닮은 한자</h3>
          <KanjiLinks kanji={alike} />
        </section>
      )}
      <nav className="neighbors" aria-label="앞뒤 한자">
        <Neighbor kanji={all[at - 1]} label="앞" />
        <span>{days[known.day - 1] ? dayName(days[known.day - 1]) : known.topic}</span>
        <Neighbor kanji={all[at + 1]} label="뒤" />
      </nav>
    </div>
  );
}

const Neighbor = ({ kanji, label }: { kanji: Kanji | undefined; label: string }) =>
  kanji ? (
    <ShallowLink className="button" href={pathOf(kanji.kanji)} aria-label={`${label} 한자 ${kanji.hun} ${kanji.eum}`}>
      <b lang="ja">{kanji.kanji}</b>
    </ShallowLink>
  ) : <i />;

export function WordRows({ title, words, opened = null }: { title?: string; words: readonly Word[]; opened?: string | null }) {
  const { history } = useStudy();
  const today = useToday();
  return (
    <section>
      {title && <h3>{title}</h3>}
      <ul className="cells ja-words">
        {words.map((word) => (
          <li key={word.word_id}>
            {/* 예문과 기록은 단어의 상세에 있다. */}
            <ShallowLink
              href={pathOf(word.word_id)} data-kanji={word.word_id}
              aria-current={word.word_id === opened ? "true" : undefined}
            >
              <b lang="ja"><Ruby word={word} /></b>
              <span>
                {word.meaning}
                <small>{progressOf(history.get(word.word_id), today)}</small>
              </span>
            </ShallowLink>
            <SpeakButton word={word} />
          </li>
        ))}
      </ul>
    </section>
  );
}
