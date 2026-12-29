"use client";

import { usePathname } from "next/navigation";
import { useEffect, useMemo } from "react";
import { Fold } from "@/app/fold";
import { usePractice } from "@/app/practice";
import { RecordStatus } from "@/app/records";
import { SignInLink } from "@/app/words/load-status";
import { ShallowLink } from "@/app/words/shallow-link";
import { blanksOf, type Article, type Line } from "@/lib/listening/rules";
import { ArticleScreen } from "./article-screen";
import { useListening, type Listening, type Problem } from "./use-listening";

export const clockOf = (seconds: number): string =>
  `${Math.floor(seconds / 60)}:${String(Math.round(seconds) % 60).padStart(2, "0")}`;

/** 상세는 서버가 준 화면이 아니라 주소를 보고 그린다. 그래야 인터넷이 없어도 열린다. */
export function ListenPanes({ account }: { account: string }) {
  const id = /^\/listen\/([^/]+)$/.exec(usePathname())?.[1] ?? null;
  const listening = useListening(account);
  const article = id === null ? null : listening.articles?.find((each) => each.id === id);
  const title = article?.title ?? "듣기";
  useEffect(() => {
    document.title = `${title} | 또나와`;
  }, [title]);

  if (article) return <ArticleScreen key={article.id} article={article} audioOf={listening.audioOf} />;
  return (
    <main className="page listen">
      <h1>듣기</h1>
      {id !== null && listening.articles && <p className="status">없는 편이에요. 목록에서 골라 주세요.</p>}
      <ListenProblem problem={listening.problem} hasOld={listening.articles !== null} />
      {!listening.articles && !listening.problem && (
        <p className="status" role="status">
          듣기를 읽는 중이에요…
        </p>
      )}
      {listening.articles?.length === 0 && (
        <div className="empty-note">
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
      {listening.articles && <Books articles={listening.articles} saved={listening.saved} />}
    </main>
  );
}

export function ListenProblem({ problem, hasOld }: { problem: Problem | null; hasOld: boolean }) {
  if (!problem || (problem.kind === "offline" && hasOld)) return null;
  return (
    <div className="problem" role="alert">
      <p>
        {problem.kind === "signed_out"
          ? "로그인이 만료됐어요."
          : problem.kind === "offline"
            ? "이 기기에 저장된 것이 없어요. 인터넷에 연결되면 받아요."
            : problem.message}
      </p>
      {problem.kind === "signed_out" && <SignInLink />}
    </div>
  );
}

function Books({ articles, saved }: { articles: readonly Article[]; saved: Listening["saved"] }) {
  const { listened } = usePractice();
  const books = useMemo(
    () =>
      [...Map.groupBy(articles, ({ book }) => book)].map(([book, each]) => {
        const rows = each.map((article) => ({
          article,
          asked: article.lines.filter(({ en }) => blanksOf(en).length > 0),
        }));
        return { book, rows, asked: rows.flatMap(({ asked }) => asked) };
      }),
    [articles],
  );
  const solvedOf = (lines: readonly Line[]) => lines.filter(({ line_id }) => listened.has(line_id)).length;
  return books.map(({ book, rows, asked }, index) => (
    <Fold
      key={book} id={`listen.${book}`} title={`CNN News Light ${book}`} startsOpen={index === 0}
      note={solvedOf(asked) === 0 ? `${rows.length}편` : `${asked.length}문장 중 ${solvedOf(asked)}문장 풀었어요`}
    >
      <ul className="lines ways articles">
        {rows.map(({ article: { id, no, title, title_ko, lines }, asked: mine }) => {
          const solved = solvedOf(mine);
          const wrong = mine.filter(({ line_id }) => listened.get(line_id)?.retry).length;
          return (
            <li key={id}>
              <ShallowLink href={`/listen/${id}`}>
                <i aria-hidden="true">{no}</i>
                <span>
                  <b lang="en">{title}</b>
                  <small>{title_ko}</small>
                  <small>
                    {clockOf(lines.at(-1)?.end ?? 0)}
                    {solved === 0
                      ? `, 빈칸 ${mine.length}문장`
                      : `, 빈칸 ${mine.length}문장 중 ${solved}문장 풀었음`}
                    {wrong > 0 && <em>, 틀림 {wrong}</em>}
                    {saved.has(id) && ", 기기에 저장됨"}
                  </small>
                </span>
              </ShallowLink>
            </li>
          );
        })}
      </ul>
    </Fold>
  ));
}
