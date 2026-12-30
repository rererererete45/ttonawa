"use client";

import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Fold } from "@/app/fold";
import { keep, readKept } from "@/app/kept";
import { usePractice } from "@/app/practice";
import { RecordStatus } from "@/app/records";
import { SetupSkeleton } from "@/app/skeleton";
import { ShallowLink } from "@/app/words/shallow-link";
import { clock } from "@/lib/clock";
import { heardIdsOf, isDue, itemsOf, subjectOf, type HeardItem } from "@/lib/listening/heard";
import { blanksOf, secondsOf, toeicPartOf, type Article } from "@/lib/listening/rules";
import { shelvesOf } from "@/lib/listening/shelves";
import type { PracticeHistory } from "@/lib/practice/history";
import { createRandom, shuffle } from "@/lib/quiz/random";
import { kstDay } from "@/lib/time";
import { ArticleScreen } from "./article-screen";
import { HeardScreen } from "./heard-round";
import { ListenProblem } from "./listen-problem";
import { useListening, type Listening } from "./use-listening";

export const clockOf = (seconds: number): string =>
  `${Math.floor(Math.round(seconds) / 60)}:${String(Math.round(seconds) % 60).padStart(2, "0")}`;

type Course = "toeic" | "news";
const COURSE_NAMES = { toeic: "토익", news: "CNN News" } as const;
const courseOf = ({ unit }: Article): Course => (unit ? "toeic" : "news");
const COURSE = "ttonawa.listen.course";

/** 한 번에 다시 푸는 문제 수 */
const AGAIN = 20;

/** 상세는 서버가 준 화면이 아니라 주소를 보고 그린다. 그래야 인터넷이 없어도 열린다. */
export function ListenPanes({ account }: { account: string }) {
  const id = /^\/listen\/([^/]+)$/.exec(usePathname())?.[1] ?? null;
  const listening = useListening(account);
  const { articles } = listening;
  const article = id === null ? null : articles?.find((each) => each.id === id);
  const [again, setAgain] = useState<readonly HeardItem[] | null>(null);
  const title = article?.title ?? "듣기";
  useEffect(() => {
    document.title = `${title} | 슬쩍`;
  }, [title]);

  if (articles && article) {
    const same = articles.filter((each) => courseOf(each) === courseOf(article));
    return (
      <ArticleScreen
        key={article.id} article={article} next={same[same.indexOf(article) + 1] ?? null}
        book={same.filter(({ book }) => book === article.book)} audioOf={listening.audioOf}
      />
    );
  }
  if (again) return <HeardScreen items={again} audioOf={listening.audioOf} onClose={() => setAgain(null)} />;
  return (
    <main className="page listen">
      <h1>듣기</h1>
      {id !== null && articles && <p className="status">없는 편이에요. 목록에서 골라 주세요.</p>}
      <ListenProblem problem={listening.problem} hasOld={articles !== null} onRetry={listening.refresh} />
      {listening.slow && articles && <p className="hint" role="status">새로 넣은 교재가 있는지 확인하는 중이에요…</p>}
      {!articles && !listening.problem && (
        <SetupSkeleton label="듣기를 읽는 중이에요" />
      )}
      {articles?.length === 0 && (
        <div className="empty-note panel">
          <h2>듣기가 아직 없어요</h2>
          <p>
            {listening.ready
              ? "시트의 listening 탭이 비어 있어요. 내용을 넣고 앱을 다시 열어 주세요."
              : "시트에 listening 탭이 생기면 여기에 나와요. 탭을 넣은 뒤 앱을 다시 열어 주세요."}
          </p>
        </div>
      )}
      {listening.skipped > 0 && <p className="hint">시트에서 읽지 못한 줄이 {listening.skipped}개 있어요.</p>}
      <RecordStatus onlyLeft />
      {articles && <Courses articles={articles} saved={listening.saved} onAgain={setAgain} />}
    </main>
  );
}

function Courses({
  articles, saved, onAgain,
}: {
  articles: readonly Article[];
  saved: Listening["saved"];
  onAgain: (items: readonly HeardItem[]) => void;
}) {
  const byCourse = useMemo(() => Map.groupBy(articles, courseOf), [articles]);
  const [picked, setPicked] = useState(() => (readKept(COURSE) === "news" ? "news" : "toeic") as Course);
  const course = byCourse.has(picked) ? picked : [...byCourse.keys()][0];
  if (!course) return null;
  return (
    <>
      {byCourse.size > 1 && (
        <div className="picks courses" role="group" aria-label="듣기의 종류">
          {(["toeic", "news"] as const).map((each) => (
            <button
              key={each} type="button" aria-pressed={course === each}
              onClick={() => {
                setPicked(each);
                keep(COURSE, each);
              }}
            >
              {COURSE_NAMES[each]}
            </button>
          ))}
        </div>
      )}
      {course === "toeic"
        ? <Toeic articles={byCourse.get("toeic")!} saved={saved} onAgain={onAgain} />
        : <News articles={byCourse.get("news")!} saved={saved} />}
    </>
  );
}

function Toeic({
  articles, saved, onAgain,
}: {
  articles: readonly Article[];
  saved: Listening["saved"];
  onAgain: (items: readonly HeardItem[]) => void;
}) {
  const { heard } = usePractice();
  const shelves = useMemo(() => shelvesOf(articles), [articles]);
  return (
    <>
      <Today articles={articles} heard={heard} onAgain={onAgain} />
      {shelves.map(({ name: shelf, books }) => (
        <section key={shelf} className="shelf" aria-label={shelf}>
          <h2>{shelf}</h2>
          <div className="books">
            {books.map(({ name, title, parts, articles: inBook }) => (
              <Fold
                key={name} id={`listen.${name}`} level={3} startsOpen={false} className="book" note={progressOf(inBook, heard)}
                title={<><Folder />{title}</>}
              >
                {parts.map(({ name: part, units }) => (
                  <section key={part} className="part" aria-label={`${title} ${part}`.trim()}>
                    {part && <h4>{part}</h4>}
                    {units.map((unit) => (
                      <Fold
                        key={unit.id} id={`listen.${unit.id}`} level={3} title={unit.title} startsOpen={false}
                        note={progressOf(unit.articles, heard)}
                      >
                        <Rows articles={unit.articles} saved={saved} />
                      </Fold>
                    ))}
                  </section>
                ))}
              </Fold>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

/** 폴더 그림. 여닫힘에 따라 모양이 바뀐다. */
function Folder() {
  return (
    <svg className="folder" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3.5 7.25a1.75 1.75 0 0 1 1.75-1.75h4.15a1.75 1.75 0 0 1 1.24.51l1.2 1.2h6.91a1.75 1.75 0 0 1 1.75 1.75v7.79a1.75 1.75 0 0 1-1.75 1.75H5.25a1.75 1.75 0 0 1-1.75-1.75z" />
    </svg>
  );
}

function progressOf(articles: readonly Article[], heard: PracticeHistory): string {
  const ids = articles.flatMap(heardIdsOf);
  const solved = ids.filter((id) => heard.has(id)).length;
  return solved === 0 ? `${ids.length}문제` : `${ids.length}문제 중 ${solved}`;
}

/** 이어서 풀 편과 다시 풀 문제 */
function Today({
  articles, heard, onAgain,
}: {
  articles: readonly Article[];
  heard: PracticeHistory;
  onAgain: (items: readonly HeardItem[]) => void;
}) {
  const today = kstDay(clock.now());
  const { next, due, sets } = useMemo(() => {
    const quizzes = articles.map((article) => ({ article, ids: heardIdsOf(article) })).filter(({ ids }) => ids.length > 0);
    // 마지막으로 푼 편의 다음부터 찾는다. 뒤에 없으면 앞에서 건너뛴 편을 낸다.
    const lastTime = (ids: readonly string[]) => Math.max(0, ...ids.map((id) => heard.get(id)?.tries.at(-1)?.time ?? 0));
    const times = quizzes.map(({ ids }) => lastTime(ids));
    const latest = times.indexOf(Math.max(...times));
    const fresh = quizzes.map(({ ids }) => ids.some((id) => !heard.has(id)));
    const from = times[latest] > 0 ? latest : 0;
    const at = fresh.findIndex((isFresh, index) => isFresh && index >= from);
    const waiting = quizzes.filter(({ ids }) => ids.some((id) => isDue(heard, id, today)));
    const isSet = (article: Article) => (toeicPartOf(article) ?? 0) >= 3;
    return {
      next: quizzes[at < 0 ? fresh.indexOf(true) : at]?.article ?? null,
      due: waiting.filter(({ article }) => !isSet(article)),
      sets: waiting.filter(({ article }) => isSet(article)).map(({ article }) => article),
    };
  }, [articles, heard, today]);
  const dueCount = due.reduce((sum, { ids }) => sum + ids.filter((id) => isDue(heard, id, today)).length, 0);
  const again = () => {
    const random = createRandom(crypto.getRandomValues(new Uint32Array(1))[0]);
    const items = due.flatMap(({ article }) => itemsOf(article, random)).filter(({ line_id }) => isDue(heard, line_id, today));
    onAgain(shuffle(items, random).slice(0, AGAIN));
  };
  if (!next && dueCount === 0 && sets.length === 0) return null;
  return (
    <section className="listen-today" aria-label="오늘 할 듣기">
      {next && (
        <ShallowLink className="go" href={`/listen/${next.id}`}>
          <small>이어서 풀기</small>
          <b>{next.title}</b>
          <small>{[next.unit.split(" / ").at(-1), subjectOf(next, heard)].filter(Boolean).join(", ")}</small>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M9 6.5v11l9-5.5z" />
          </svg>
        </ShallowLink>
      )}
      {dueCount > 0 && (
        <button type="button" onClick={again}>
          틀린 문제 {Math.min(dueCount, AGAIN)}개 다시 풀기
        </button>
      )}
      {sets.slice(0, 2).map((article) => (
        <ShallowLink key={article.id} className="again" href={`/listen/${article.id}`}>
          <small>다시 풀 세트</small>
          <b>{article.title}</b>
          <small>{[article.unit.split(" / ").at(-1), article.title_ko].filter(Boolean).join(", ")}</small>
        </ShallowLink>
      ))}
    </section>
  );
}

function News({ articles, saved }: { articles: readonly Article[]; saved: Listening["saved"] }) {
  const { listened } = usePractice();
  const books = useMemo(() => [...Map.groupBy(articles, ({ book }) => book)], [articles]);
  return books.map(([book, each], index) => {
    const asked = each.flatMap(({ lines }) => lines).filter(({ en }) => blanksOf(en).length > 0);
    const solved = asked.filter(({ line_id }) => listened.has(line_id)).length;
    return (
      <Fold
        key={book} id={`listen.${book}`} title={`CNN News Light ${book}`} startsOpen={index === 0}
        note={solved === 0 ? `${each.length}편` : `${asked.length}문장 중 ${solved}문장 풀었어요`}
      >
        <Rows articles={each} saved={saved} />
      </Fold>
    );
  });
}

function Rows({ articles, saved }: { articles: readonly Article[]; saved: Listening["saved"] }) {
  const { listened, heard } = usePractice();
  return (
    <ul className="lines ways articles">
      {articles.map((article) => {
        const { id, no, unit, title, lines, track } = article;
        const subject = subjectOf(article, heard);
        const quiz = heardIdsOf(article);
        // 문제가 있는 편은 문제로, 없는 편은 빈칸으로 얼마나 했는지 센다.
        const [ids, history, what] = quiz.length > 0
          ? [quiz, heard, "문제"] as const
          : [lines.filter(({ en }) => blanksOf(en).length > 0).map(({ line_id }) => line_id), listened, "문장"] as const;
        const solved = ids.filter((each) => history.has(each)).length;
        const wrong = ids.filter((each) => history.get(each)?.retry).length;
        const label = quiz.length > 0 ? "" : "빈칸 ";
        return (
          <li key={id}>
            <ShallowLink href={`/listen/${id}`}>
              <i aria-hidden="true">{no}</i>
              <span>
                <b lang={unit ? undefined : "en"}>{title}</b>
                {subject && <small>{subject}</small>}
                <small>
                  {clockOf(secondsOf(article))}
                  {ids.length > 0 && (solved === 0
                    ? `, ${label}${ids.length}${what}`
                    : `, ${label}${ids.length}${what} 중 ${solved}${what} 풀었음`)}
                  {wrong > 0 && <em>, 틀림 {wrong}</em>}
                  {saved.has(track) && ", 기기에 저장됨"}
                </small>
              </span>
            </ShallowLink>
          </li>
        );
      })}
    </ul>
  );
}
