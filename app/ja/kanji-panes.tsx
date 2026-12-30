"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { LoadStatus } from "@/app/words/load-status";
import { ShallowLink } from "@/app/words/shallow-link";
import { useStudy } from "@/app/study";
import { useWords } from "@/app/words/words-context";
import { dayName, isKanjiWord } from "@/lib/japanese/calendar";
import { levelOfKanji, searchKanji, searchWords, wordsByHead } from "@/lib/japanese/search";
import type { Kanji } from "@/lib/japanese/rules";
import { LEVELS } from "@/lib/study/memory";
import { parseWordId } from "@/lib/words/rules";
import { DayOptions } from "./day-options";
import { useJapanese } from "./japanese-context";
import { pathOf } from "./links";
import { KanjiDetail, WordRows } from "./kanji-detail";
import { NoSheet } from "./no-sheet";
import { useCurriculum } from "./today";
import { WordDetail } from "./word-detail";

const NO_WORDS: never[] = [];

/** 주소에서 열린 한자. 목록이면 null */
function openedIn(pathname: string): string | null {
  const [, segment] = /^\/ja\/words\/([^/]+)$/.exec(pathname) ?? [];
  try {
    return segment ? decodeURIComponent(segment) : null;
  } catch {
    return segment;
  }
}

/** 넓은 화면은 목록과 상세를 나란히, 좁은 화면은 하나씩 보여 준다. 영어 단어장과 같은 틀이다. */
export function KanjiPanes({ children }: { children: ReactNode }) {
  const opened = openedIn(usePathname());
  const list = useRef<HTMLElement>(null);
  const detail = useRef<HTMLElement>(null);
  const wasOpened = useRef(opened);
  const { data } = useWords();
  const isWord = opened !== null && parseWordId(opened) !== null;
  const title = (isWord ? data?.words.find(({ word_id }) => word_id === opened)?.word : opened) ?? "단어장";
  // 상세를 닫아 초점이 사라졌으면 보던 한자로 돌려준다.
  useEffect(() => {
    const before = wasOpened.current;
    if (before && !opened && document.activeElement === document.body) {
      list.current?.querySelector<HTMLElement>(`[data-kanji="${CSS.escape(before)}"]`)?.focus({ preventScroll: true });
    }
    // 다른 한자로 넘기면 상세를 처음부터 보인다.
    detail.current?.scrollTo(0, 0);
    wasOpened.current = opened;
  }, [opened]);
  useEffect(() => {
    document.title = `${title} | 슬쩍`;
  }, [title]);
  return (
    <main className="words kanji" data-opened={opened !== null}>
      <section ref={list} className="list-pane" aria-label="단어 목록">
        <KanjiList opened={opened} />
      </section>
      <section ref={detail} className="detail-pane" aria-label="단어 상세">
        {opened === null ? (
          // 넓은 화면의 오른쪽에만 보인다.
          <p className="status">목록에서 한자나 단어를 고르면 여기에 보여요.</p>
        ) : isWord ? (
          <WordDetail key={opened} id={opened} />
        ) : (
          <KanjiDetail key={opened} kanji={opened} />
        )}
        {children}
      </section>
    </main>
  );
}

/** 찾은 한자와 단어를 이만큼까지 보인다. */
const FOUND_MOST = 120;
const WORDS_MOST = 60;

function KanjiList({ opened }: { opened: string | null }) {
  const { data } = useWords();
  const { kanji, byKanji, days, ready, skipped } = useJapanese();
  const { history } = useStudy();
  const curriculum = useCurriculum();
  const [query, setQuery] = useState("");
  const wanted = useDeferredValue(query);
  // 오늘 화면의 지도에서 왔으면 그날을, 한자를 바로 열었으면 그 한자를 배우는 날을 편다.
  const [picked, setPicked] = useState<number | null>(null);
  const words = data?.words ?? NO_WORDS;
  const dayOf = (id: string) => (byKanji.get(id) ?? words.find(({ word_id }) => word_id === id))?.day || undefined;
  // 상세에서 앞뒤 한자로 넘기면 목록도 그 한자의 날로 따라간다.
  const [shownKanji, setShownKanji] = useState(opened);
  if (shownKanji !== opened) {
    setShownKanji(opened);
    setPicked((opened && dayOf(opened)) || picked);
  }
  const wantedDay = picked ?? dayInUrl() ?? (opened ? dayOf(opened) : undefined) ?? curriculum?.now[0] ?? 1;
  const day = Math.min(wantedDay, Math.max(1, days.length));
  const byHead = useMemo(() => wordsByHead(words), [words]);
  const found = useMemo(() => searchKanji(kanji, byHead, wanted), [kanji, byHead, wanted]);
  const foundWords = useMemo(() => searchWords(words, wanted), [words, wanted]);
  const searching = wanted.trim() !== "";
  const shown = searching ? found.slice(0, FOUND_MOST) : kanji.filter((each) => each.day === day);
  // 한자로 배우는 단어는 한자의 상세에 있다. 여기에는 JLPT 단어장에서 온 것만 늘어놓는다.
  const rows = useMemo(
    () => (searching ? foundWords.slice(0, WORDS_MOST)
      : words.filter((word) => word.day === day && !word.archived && (shown.length === 0 || !isKanjiWord(word)))),
    [searching, foundWords, words, day, shown.length],
  );
  const info = curriculum?.days.find((each) => each.day === day);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (opened) scroller.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
  }, [opened, day]);
  const go = (next: number) => {
    setPicked(next);
    scroller.current?.scrollTo(0, 0);
  };

  return (
    <>
      <header className="list-header">
        <div className="title-row">
          <h1>단어장</h1>
          {data && ready && <p role="status">{(searching ? found.length + foundWords.length : words.length).toLocaleString("ko-KR")}개{searching && " 찾음"}</p>}
        </div>
        <LoadStatus waiting={null} />
        {ready && (
          <>
            <label className="search">
              <span className="hidden">한자와 단어 찾기</span>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13M15.500 15.500L20 20" />
              </svg>
              <input
                type="search" value={query} placeholder="한자, 단어, 뜻, 읽기" enterKeyHint="search" autoComplete="off"
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            {!searching && (
              <div className="day-row">
                <button type="button" className="round-button" aria-label="앞 일차" disabled={day <= 1} onClick={() => go(day - 1)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 6l-6 6 6 6" /></svg>
                </button>
                <label className="menu">
                  <span className="hidden">일차</span>
                  <select value={day} onChange={(event) => go(Number(event.target.value))}>
                    <DayOptions days={days.map((each) => [each.day, dayName(each)])} />
                  </select>
                </label>
                <button type="button" className="round-button" aria-label="다음 일차" disabled={day >= days.length} onClick={() => go(day + 1)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 6l6 6-6 6" /></svg>
                </button>
              </div>
            )}
          </>
        )}
      </header>
      <div ref={scroller} className="kanji-scroll">
        {ready === false && <NoSheet />}
        {ready && !searching && info && (
          <div className="day-info">
            <p>
              {info.kanji > 0 && `한자 ${info.kanji}개, `}단어 {info.words}개
              {info.seen > 0 && ` 중 ${info.seen}개 봤어요`}
            </p>
            <Link className="button" href={`/ja/quiz?day=${day}`} prefetch={false}>
              시험 보기
            </Link>
          </div>
        )}
        {ready && searching && found.length + foundWords.length === 0 && (
          <p className="status">찾은 것이 없어요. 発, 필 발, はつ, 발언처럼 찾아 보세요.</p>
        )}
        {shown.length > 0 && (
          <ul className="kanji-grid">
            {shown.map((each) => (
              <KanjiCell key={each.kanji} kanji={each} opened={each.kanji === opened} level={levelOfKanji(byHead.get(each.kanji) ?? [], history)} />
            ))}
          </ul>
        )}
        {ready && shown.length > 0 && (
          <ul className="legend" aria-label="색의 뜻">
            <li><i data-level="unseen" aria-hidden="true" /><span>안 봄</span></li>
            {LEVELS.toReversed().map(({ key, label }) => (
              <li key={key}><i data-level={key} aria-hidden="true" /><span>{label}</span></li>
            ))}
          </ul>
        )}
        {rows.length > 0 && <WordRows words={rows} opened={opened} />}
        {searching && (found.length > FOUND_MOST || foundWords.length > WORDS_MOST) && (
          <p className="hint">앞의 것만 보여요. 더 적으면 줄어들어요.</p>
        )}
        {skipped.length > 0 && (
          <details className="skipped">
            <summary>시트에서 읽지 못한 행 {skipped.length}개</summary>
            <ul>
              {skipped.map(({ tab, row, problem }) => (
                <li key={`${tab}-${row}`}><strong>{tab} 탭 {row}행</strong> {problem}</li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </>
  );
}

/** 주소에 적힌 일차. 자료를 받은 뒤에만 쓰여서 서버가 그린 화면과 어긋나지 않는다. */
function dayInUrl(): number | undefined {
  if (typeof window === "undefined") return undefined;
  const day = Number(new URLSearchParams(window.location.search).get("day"));
  return Number.isInteger(day) && day >= 1 ? day : undefined;
}

function KanjiCell({ kanji: { kanji, hun, eum }, level, opened }: { kanji: Kanji; level: string; opened: boolean }) {
  return (
    <li>
      <ShallowLink
        href={pathOf(kanji)} data-kanji={kanji} data-level={level}
        aria-current={opened ? "true" : undefined}
      >
        <b lang="ja">{kanji}</b>
        <span>{hun} {eum}</span>
      </ShallowLink>
    </li>
  );
}
