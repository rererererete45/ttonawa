"use client";

import { useEffect, useRef, useState } from "react";
import { Score } from "@/app/quiz/score";
import { RecordStatus, useRecords } from "@/app/records";
import { clock } from "@/lib/clock";
import { examsOf, type Exam, type Form, type PartScore } from "@/lib/listening/exam";
import { itemOf } from "@/lib/listening/heard";
import { HEARD_KIND_NAMES, HEARD_TIPS, type HeardKind } from "@/lib/listening/kinds";
import { plainOf } from "@/lib/listening/rules";
import { kindScores, scoresOf, type Solved } from "@/lib/listening/solved";
import type { Task } from "@/lib/listening/tasks";
import { RETRY_DAYS } from "@/lib/practice/config";
import { createRandom } from "@/lib/quiz/random";
import { addDays, dayLabel, kstDay } from "@/lib/time";
import { HeardLine, markOf } from "./heard-round";
import { ListenProblem } from "./listen-problem";
import { PART_NAMES, scoreText } from "./scores";
import { Asked, WholeScript } from "./talk-set";
import type { Listening } from "./use-listening";
import { useClip, usePlaying } from "./use-player";

/** 이보다 적게 풀면 우연히 맞거나 틀린 것이 점수를 크게 바꾼다. */
const ENOUGH = 25;

export function PartResult({
  form, solved, session, clipOf, onKind, onAgain, onClose,
}: {
  form: Form;
  solved: readonly Solved[];
  /** 시험이면 그 번호, 연습이면 null */
  session: string | null;
  clipOf: Listening["clipOf"];
  /** 많이 틀린 유형만 더 푼다. */
  onKind: (part: Task["part"], kind: HeardKind) => void;
  onAgain: () => void;
  onClose: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
    window.scrollTo({ top: 0 });
  }, []);
  const { entries } = useRecords().records;
  const right = solved.filter(({ correct }) => correct).length;
  const parts = scoresOf(solved);
  const kinds = kindScores(solved);
  /** 가장 많이 틀린 유형. 하나씩만 틀렸으면 고르지 않는다. */
  const weakest = kinds.find(({ right: rights, total }) => total - rights > 1);
  const missed = solved.filter(({ correct }) => !correct);
  // 같은 대화의 문제는 한 번만 보여 준다.
  const groups = [...Map.groupBy(missed, ({ task }) => task).entries()];
  const before = session === null ? null : examsOf(entries).find((exam) => exam.id !== session && exam.form === form && exam.total === solved.length);
  const again = addDays(kstDay(clock.now()), RETRY_DAYS[0]);
  return (
    <main className="result heard-result">
      <section className="desk">
        <h1 ref={heading} tabIndex={-1}>
          {solved.length}문제 중 {right}문제를 맞혔어요
        </h1>
        <Score clean={right} missed={solved.length - right} />
        {session !== null && <Estimate form={form} parts={parts} total={solved.length} right={right} before={before ?? null} />}
        <div className="actions">
          <button type="button" onClick={onClose}>
            {session === null ? "마치기" : "돌아가기"}
          </button>
          {weakest ? (
            <button type="button" className="primary" onClick={() => onKind(weakest.part, weakest.kind)}>
              약점 더 풀기
            </button>
          ) : (
            <button type="button" className="primary" onClick={onAgain}>
              {session === null ? "더 풀기" : "연습하기"}
            </button>
          )}
        </div>
      </section>
      <div className="page">
        <RecordStatus />
        <section aria-labelledby="kinds-title">
          <h2 id="kinds-title">유형마다 맞힌 수</h2>
          <dl className="facts cells">
            {parts.length > 1 && parts.map(({ part, right: rights, total }) => (
              <div key={part}>
                <dt>
                  <b>Part {part}</b> {PART_NAMES[part]}
                </dt>
                <dd>
                  {total}개 중 {rights}개
                </dd>
              </div>
            ))}
            {kinds.filter(({ right: rights, total }) => parts.length === 1 || rights < total).map(({ part, kind, right: rights, total }) => (
              <div key={`${part}-${kind}`} data-missed={rights < total}>
                <dt>{HEARD_KIND_NAMES[kind]}</dt>
                <dd>
                  {total}개 중 {rights}개
                </dd>
              </div>
            ))}
          </dl>
          {weakest && (
            <div className="panel weakest">
              <p>
                이번에는 <b>{HEARD_KIND_NAMES[weakest.kind]}</b> 문제를 가장 많이 틀렸어요. {HEARD_TIPS[weakest.kind]}
              </p>
            </div>
          )}
        </section>
        {missed.length > 0 && (
          <section aria-labelledby="missed-title">
            <h2 id="missed-title">틀린 문제 {missed.length}개</h2>
            <p className="hint">
              눌러서 다시 들어 보세요. 소리를 외워서 맞히지 않게, {RETRY_DAYS[0]}일 뒤인 {dayLabel(again)}부터 연습에 다시 나와요.
            </p>
            <ul className="reviews">
              {groups.map(([task, each]) => (
                <Review key={task.group + each[0].id} task={task} missed={each} clipOf={clipOf} />
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}

/** 예상 점수. 문제마다 어려운 정도가 달라 범위로만 보여 준다. */
function Estimate({
  form, parts, total, right, before,
}: {
  form: Form;
  parts: readonly PartScore[];
  total: number;
  right: number;
  before: Exam | null;
}) {
  const change = before ? right - before.right : 0;
  const score = scoreText(parts);
  return (
    <div className="estimate">
      {score && (
        <p>
          <small>{form === "lc" ? "LC 예상 점수" : "LC 전체를 이만큼 맞히면"}</small>
          <strong>{score}</strong>
        </p>
      )}
      {before && (
        <p>
          {change === 0 ? "지난번과 똑같이 맞혔어요." : `지난번보다 ${Math.abs(change)}문제 ${change > 0 ? "더" : "덜"} 맞혔어요.`}
        </p>
      )}
      <p className="hint">
        {!score ? "LC 예상 점수는 Part 2, 3, 4나 LC 모의시험을 25문제 넘게 풀면 나와요."
          : total < ENOUGH ? "ETS 문제집에 실린 참고용 환산표로 냈어요. 적게 풀어서 범위를 넓게 잡았어요."
          : "ETS 문제집에 실린 참고용 환산표로 냈어요. 실제 점수는 회차의 난이도에 따라 달라요."}
      </p>
    </div>
  );
}

/** 틀린 문제 하나. 누르면 음원을 받아 대본과 함께 다시 들려준다. */
function Review({
  task, missed, clipOf,
}: {
  task: Task;
  missed: readonly Solved[];
  clipOf: Listening["clipOf"];
}) {
  const [open, setOpen] = useState(false);
  const { article: { lines }, part } = task;
  const textOf = (id: string) => plainOf(lines.find(({ line_id }) => line_id === id)?.en ?? "");
  return (
    <li>
      <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
        <summary>
          <span>
            {missed.map(({ id }) => <span key={id} lang="en">{textOf(id)}</span>)}
            <small>
              Part {part}, {[...new Set(missed.map(({ kind }) => HEARD_KIND_NAMES[kind]))].join(", ")}
            </small>
          </span>
        </summary>
        {open && <Replay task={task} missed={missed} clipOf={clipOf} />}
      </details>
    </li>
  );
}

function Replay({ task, missed, clipOf }: { task: Task; missed: readonly Solved[]; clipOf: Listening["clipOf"] }) {
  const { article, from, to, part } = task;
  const { player, problem, retry } = useClip(task, clipOf);
  const playing = usePlaying(player);
  const play = (first: number, last: number, rate = 1) => {
    player?.setRate(rate);
    void player?.play(first, last);
  };
  const [item] = useState(() => (part <= 2 ? itemOf(article, missed[0].id, createRandom(1)) : null));
  return (
    <div className="replay">
      <ListenProblem problem={problem} hasOld={false} onRetry={retry} />
      <div className="actions hear">
        <button type="button" disabled={!player} onClick={() => (playing.playing ? player?.stop() : play(from, to))}>
          {!player ? "음원을 받는 중…" : playing.playing ? "멈추기" : "다시 듣기"}
        </button>
        <button type="button" disabled={!player} onClick={() => play(from, to, 0.7)}>
          천천히 듣기
        </button>
      </div>
      {item ? (
        <>
          {item.scene && <p className="scene">{item.scene}</p>}
          <ol className="heard-lines">
            {article.lines.slice(item.from, item.to + 1).map((line, at) => (
              <HeardLine
                key={line.line_id} line={line} now={playing.line === item.from + at} mark={markOf(item, at, missed[0].picked)}
                onPlay={() => play(item.from + at, item.from + at)}
              />
            ))}
          </ol>
          {missed[0].picked === null && <p className="hint">답을 고르지 못한 문제예요.</p>}
          {item.note && <p className="note">{item.note}</p>}
        </>
      ) : (
        <>
          <ol className="talk-questions">
            {article.questions.flatMap((question, at) => {
              const wrong = missed.find(({ id }) => id === question.line_id);
              return wrong ? [
                <Asked
                  key={question.line_id} question={question} at={at} article={article} picked={wrong.picked} done now={playing.line}
                  onPick={() => undefined} onPlay={(index) => play(index, index)}
                />,
              ] : [];
            })}
          </ol>
          <WholeScript article={article} last={to} now={playing.line} player={player} />
        </>
      )}
    </div>
  );
}
