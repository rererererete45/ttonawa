"use client";

import {
  memo, useDeferredValue, useEffect, useMemo, useRef, useState, type KeyboardEvent,
} from "react";
import { flushSync } from "react-dom";
import type { Word, WordsResponse } from "@/lib/words/rules";
import {
  bookName, booksIn, countSkipped, daysOf, filterWords, groupSkipped, hasDayTopic, listPos, NO_FILTER, placeOf,
  sortBooks, visibleRange, type Filter, type Topics,
} from "@/lib/words/view";
import { Bone, Skeleton } from "@/app/skeleton";
import { LoadStatus } from "./load-status";
import { ShallowLink } from "./shallow-link";
import { useWords } from "./words-context";

const count = new Intl.NumberFormat("ko-KR");

/** opened는 상세에 열린 단어의 번호 */
export function WordList({ opened }: { opened: string | null }) {
  const { data, topics, loading, offline, refresh } = useWords();
  const [filter, setFilter] = useState<Filter>(NO_FILTER);
  // 글자를 치는 동안 목록 계산이 입력을 막지 않게 한다.
  const applied = useDeferredValue(filter);
  const words = data?.words;
  const found = useMemo(() => filterWords(words ?? [], applied), [words, applied]);
  const pos = useMemo(() => listPos(words ?? []), [words]);
  // 내 단어장은 비어 있어도 보여 준다. 나머지 책은 시트에 넣은 뒤에 보인다.
  const books = useMemo(() => sortBooks([...booksIn(words ?? []), "D"]), [words]);
  const days = useMemo(
    () => daysOf(words ?? [], topics, filter.book ? [filter.book] : null), [words, topics, filter.book],
  );
  const change = (part: Partial<Filter>) => setFilter((before) => ({ ...before, ...part }));
  const filtered = applied.book || applied.day || applied.pos || applied.query.trim();

  return (
    <>
      <header className="list-header">
        <div className="title-row">
          <h1>단어장</h1>
          <p role="status">{data && `${count.format(found.length)}개`}</p>
          {data && filtered && (
            <button type="button" className="plain" aria-label="조건 지우기" onClick={() => setFilter(NO_FILTER)}>
              지우기
            </button>
          )}
          {data && (
            <button
              type="button" className="round-button" disabled={loading} data-busy={loading}
              aria-label={loading ? "읽는 중" : "새로 읽기"} onClick={() => void refresh()}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3L20 9.3M20 4.3v5h-5" />
              </svg>
            </button>
          )}
          {offline ? (
            <button type="button" className="primary round-button" aria-label="추가하기" disabled>
              <Plus />
            </button>
          ) : (
            <ShallowLink className="button primary round-button" href="/words/new" aria-label="추가하기">
              <Plus />
            </ShallowLink>
          )}
        </div>
        {offline && data && (
          <p className="offline-note" role="status">
            인터넷이 끊겨서 이 기기에 저장한 단어를 보여 줘요. 추가와 수정은 연결되면 할 수 있어요.
          </p>
        )}
        {data && (
          <>
            <div className="search">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 10.5a6.5 6.5 0 1 0 13 0a6.5 6.5 0 1 0-13 0M15.5 15.5L20 20" />
              </svg>
              <input
                type="search"
                aria-label="단어나 뜻 검색"
                placeholder="단어나 뜻 검색"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                value={filter.query}
                onChange={(event) => change({ query: event.target.value })}
              />
            </div>
            <div className="selects">
              <div className="menu" data-on={filter.book !== ""}>
                <select
                  aria-label="책"
                  value={filter.book}
                  onChange={(event) => {
                    const book = event.target.value;
                    const has = book === "" || daysOf(words ?? [], topics, [book]).some(([day]) => day === filter.day);
                    change({ book, ...(!has && { day: 0 }) });
                  }}
                >
                  <option value="">모든 책</option>
                  {books.map((book) => (
                    <option key={book} value={book}>
                      {bookName(book)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="menu" data-on={filter.day !== 0}>
                <select
                  aria-label="Day"
                  value={filter.day}
                  onChange={(event) => change({ day: Number(event.target.value) })}
                >
                  <option value={0}>모든 Day</option>
                  {days.map(([day, topic]) => (
                    <option key={day} value={day}>
                      Day {day} {(!filter.book || hasDayTopic(filter.book)) && topic}
                    </option>
                  ))}
                </select>
              </div>
              <div className="menu" data-on={filter.pos !== ""}>
                <select
                  aria-label="품사"
                  value={filter.pos}
                  onChange={(event) => change({ pos: event.target.value })}
                >
                  <option value="">모든 품사</option>
                  {pos.map((each) => (
                    <option key={each}>{each}</option>
                  ))}
                </select>
              </div>
            </div>
            <Skipped skipped={data.skipped} />
          </>
        )}
      </header>
      <LoadStatus waiting={<ListSkeleton />} />
      {data &&
        (found.length > 0 ? (
          // 조건이 바뀌면 맨 위부터 다시 보여 준다.
          <Rows key={JSON.stringify(applied)} words={found} topics={topics} filter={applied} opened={opened} />
        ) : (
          <p className="status">
            {filtered ? "조건에 맞는 단어가 없어요." : "단어장이 비어 있어요. 단어를 추가해 보세요."}
          </p>
        ))}
    </>
  );
}

const ListSkeleton = () => (
  <Skeleton label="단어를 불러오는 중이에요" className="list-skeleton">
    <Bone height={2.75} />
    <Bone height={2.75} />
    <div className="cells">
      {Array.from({ length: 9 }, (_, index) => (
        <div key={index} className="cell">
          <Bone width={6 + ((index * 5) % 4)} height={1.25} />
          <Bone width={4} />
        </div>
      ))}
    </div>
  </Skeleton>
);

const Plus = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5 12h14M12 5v14" />
  </svg>
);

function Skipped({ skipped }: { skipped: WordsResponse["skipped"] }) {
  const total = countSkipped(skipped);
  if (total === 0) return null;
  return (
    <details className="skipped">
      <summary>시트에서 빠진 행 {count.format(total)}개</summary>
      <ul>
        {groupSkipped(skipped).map(({ title, help, details }) => (
          <li key={title}>
            <strong>{title}</strong>
            <p>{help}</p>
            {details.slice(0, 5).map((detail) => (
              <p key={detail}>{detail}</p>
            ))}
            {details.length > 5 && <p>외 {details.length - 5}개</p>}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** 줄 높이. words.css의 .row와 같다. */
const ROW_REM = 4.5;

/** 보이는 줄만 그린다. 목록은 Tab 한 번으로 지나가고, 안에서는 화살표로 움직인다. */
function Rows({
  words, topics, filter, opened,
}: {
  words: readonly Word[];
  topics: Topics;
  filter: Filter;
  opened: string | null;
}) {
  const box = useRef<HTMLUListElement>(null);
  const [size, setSize] = useState({ view: 0, row: ROW_REM * 16 });
  const [firstRow, setFirstRow] = useState(0);
  const [active, setActive] = useState(0);
  const current = Math.min(active, words.length - 1);

  useEffect(() => {
    const element = box.current!;
    const observer = new ResizeObserver(() => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      setSize({ view: element.clientHeight, row: ROW_REM * rem });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const { start, end } = visibleRange(firstRow * size.row, size.view, size.row, words.length);
  const shown = Array.from({ length: end - start }, (_, index) => start + index);
  // 화살표로 고른 줄은 화면 밖으로 밀려나도 남겨야 키보드 위치를 잃지 않는다.
  if (current < start) shown.unshift(current);
  else if (current >= end) shown.push(current);

  function move(event: KeyboardEvent) {
    const page = Math.max(1, Math.floor(size.view / size.row) - 1);
    const target = {
      ArrowDown: current + 1,
      ArrowUp: current - 1,
      PageDown: current + page,
      PageUp: current - page,
      Home: 0,
      End: words.length - 1,
    }[event.key];
    if (target === undefined || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const next = Math.max(0, Math.min(words.length - 1, target));
    const element = box.current!;
    const top = next * size.row;
    if (top < element.scrollTop) element.scrollTop = top;
    else if (top + size.row > element.scrollTop + size.view) {
      element.scrollTop = top + size.row - size.view;
    }
    flushSync(() => {
      setActive(next);
      setFirstRow(Math.floor(element.scrollTop / size.row));
    });
    element.querySelector<HTMLElement>(`[data-index="${next}"]`)?.focus({ preventScroll: true });
  }

  return (
    <ul
      ref={box}
      className="rows"
      onScroll={(event) => setFirstRow(Math.floor(event.currentTarget.scrollTop / size.row))}
      onKeyDown={move}
    >
      <li className="spacer" aria-hidden="true" style={{ height: words.length * size.row }} />
      {shown.map((index) => (
        <Row
          key={words[index].word_id}
          word={words[index]}
          place={placeOf(words[index], topics, filter)}
          index={index}
          total={words.length}
          top={index * size.row}
          focusable={index === current}
          opened={words[index].word_id === opened}
          onFocus={setActive}
        />
      ))}
    </ul>
  );
}

const Row = memo(function Row({
  word, place, index, total, top, focusable, opened, onFocus,
}: {
  word: Word;
  place: string;
  index: number;
  total: number;
  top: number;
  focusable: boolean;
  opened: boolean;
  onFocus: (index: number) => void;
}) {
  return (
    <li className="row" style={{ top }} aria-setsize={total} aria-posinset={index + 1}>
      <ShallowLink
        href={`/words/${word.word_id}`}
        data-index={index}
        tabIndex={focusable ? 0 : -1}
        aria-current={opened ? "true" : undefined}
        onFocus={() => onFocus(index)}
      >
        <span className="row-word" lang="en">
          {word.word}
        </span>
        <span className="row-pos">{word.archived ? "보관함" : word.pos}</span>
        <span className="row-meaning">{word.meaning}</span>
        <span className="row-place">{place}</span>
      </ShallowLink>
    </li>
  );
});
