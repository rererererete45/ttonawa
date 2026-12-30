"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { LoadStatus } from "@/app/words/load-status";
import { ShallowLink } from "@/app/words/shallow-link";
import { useStudy } from "@/app/study";
import { useWords } from "@/app/words/words-context";
import { levelOfKanji, searchKanji, wordsByHead } from "@/lib/japanese/search";
import type { Kanji } from "@/lib/japanese/rules";
import { LEVELS } from "@/lib/study/memory";
import { useJapanese } from "./japanese-context";
import { KanjiDetail } from "./kanji-detail";
import { NoSheet } from "./no-sheet";
import { useCurriculum } from "./today";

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
    document.title = `${opened ?? "한자"} | 슬쩍`;
  }, [opened]);
  return (
    <main className="words kanji" data-opened={opened !== null}>
      <section ref={list} className="list-pane" aria-label="한자 목록">
        <KanjiList opened={opened} />
      </section>
      <section ref={detail} className="detail-pane" aria-label="한자 상세">
        {opened === null ? (
          // 넓은 화면의 오른쪽에만 보인다.
          <p className="status">목록에서 한자를 고르면 여기에 보여요.</p>
        ) : (
          <KanjiDetail key={opened} kanji={opened} />
        )}
        {children}
      </section>
    </main>
  );
}

/** 찾은 한자를 이만큼까지 보인다. */
const FOUND_MOST = 120;

function KanjiList({ opened }: { opened: string | null }) {
  const { data } = useWords();
  const { kanji, byKanji, ready, skipped } = useJapanese();
  const { history } = useStudy();
  const curriculum = useCurriculum();
  const [query, setQuery] = useState("");
  const wanted = useDeferredValue(query);
  // 오늘 화면의 지도에서 왔으면 그날을, 한자를 바로 열었으면 그 한자를 배우는 날을 편다.
  const [picked, setPicked] = useState<number | null>(null);
  // 상세에서 앞뒤 한자로 넘기면 목록도 그 한자의 날로 따라간다.
  const [shownKanji, setShownKanji] = useState(opened);
  if (shownKanji !== opened) {
    setShownKanji(opened);
    setPicked((opened && byKanji.get(opened)?.day) || picked);
  }
  const day = picked ?? dayInUrl() ?? (opened ? byKanji.get(opened)?.day : undefined) ?? curriculum?.now[0] ?? 1;
  const byHead = useMemo(() => wordsByHead(data?.words ?? []), [data]);
  const found = useMemo(() => searchKanji(kanji, byHead, wanted), [kanji, byHead, wanted]);
  const searching = wanted.trim() !== "";
  const shown = searching ? found.slice(0, FOUND_MOST) : kanji.filter((each) => each.day === day);
  const info = curriculum?.days.find((each) => each.day === day);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (opened) scroller.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
  }, [opened, day]);
  const go = (next: number) => {
    setPicked(next);
    scroller.current?.scrollTo(0, 0);
  };
  const days = [...new Set(kanji.map((each) => each.day))];

  return (
    <>
      <header className="list-header">
        <div className="title-row">
          <h1>한자</h1>
          {data && ready && <p role="status">{searching ? `${found.length.toLocaleString("ko-KR")}개 찾음` : `${kanji.length.toLocaleString("ko-KR")}개`}</p>}
        </div>
        <LoadStatus waiting={null} />
        {ready && (
          <>
            <label className="search">
              <span className="hidden">한자 찾기</span>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13M15.500 15.500L20 20" />
              </svg>
              <input
                type="search" value={query} placeholder="한자, 뜻과 음, 읽기" enterKeyHint="search" autoComplete="off"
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
                    {days.map((each) => (
                      <option key={each} value={each}>
                        {each}일차 {kanji.find((one) => one.day === each)?.topic}
                      </option>
                    ))}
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
              {info.level}, 한자 {info.kanji}개, 단어 {info.words}개
              {info.seen > 0 && ` 중 ${info.seen}개 봤어요`}
            </p>
            <Link className="button" href={`/ja/quiz?day=${day}`} prefetch={false}>
              시험 보기
            </Link>
          </div>
        )}
        {ready && searching && found.length === 0 && (
          <p className="status">찾은 한자가 없어요. 発, 필 발, はつ, 발언처럼 찾아 보세요.</p>
        )}
        <ul className="kanji-grid">
          {shown.map((each) => (
            <KanjiCell key={each.kanji} kanji={each} opened={each.kanji === opened} level={levelOfKanji(byHead.get(each.kanji) ?? [], history)} />
          ))}
        </ul>
        {searching && found.length > FOUND_MOST && <p className="hint">앞의 {FOUND_MOST}개만 보여요. 더 적으면 줄어들어요.</p>}
        {ready && shown.length > 0 && (
          <ul className="legend" aria-label="색의 뜻">
            <li><i data-level="unseen" aria-hidden="true" /><span>안 봄</span></li>
            {LEVELS.toReversed().map(({ key, label }) => (
              <li key={key}><i data-level={key} aria-hidden="true" /><span>{label}</span></li>
            ))}
          </ul>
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
        href={`/ja/words/${encodeURIComponent(kanji)}`} data-kanji={kanji} data-level={level}
        aria-current={opened ? "true" : undefined}
      >
        <b lang="ja">{kanji}</b>
        <span>{hun} {eum}</span>
      </ShallowLink>
    </li>
  );
}
