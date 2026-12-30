"use client";

import { useEffect, useState } from "react";
import { moveTo } from "@/app/motion";
import { itemOf, type HeardItem, type Picks } from "@/lib/listening/heard";
import { solvedItems, solvedSet, type Solved } from "@/lib/listening/solved";
import { countOf, type Task } from "@/lib/listening/tasks";
import { createRandom } from "@/lib/quiz/random";
import { HeardScreen } from "./heard-round";
import { ListenProblem } from "./listen-problem";
import { TalkSet } from "./talk-set";
import type { Listening } from "./use-listening";
import { useClip } from "./use-player";

export const newSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0];

/** 여러 교재에서 고른 문제를 이어서 푼다. 하나씩 푸는 Part 1과 2를 먼저, 세트로 푸는 Part 3과 4를 나중에 낸다. */
export function PartRun({
  tasks, clipOf, onDone, onClose,
}: {
  tasks: readonly Task[];
  clipOf: Listening["clipOf"];
  onDone: (solved: readonly Solved[]) => void;
  onClose: () => void;
}) {
  const [{ singles, items, sets, session }] = useState(() => {
    const random = createRandom(newSeed());
    const singles = tasks.filter(({ part }) => part <= 2);
    return {
      singles, sets: tasks.filter(({ part }) => part >= 3), session: crypto.randomUUID() as string,
      items: singles.map(({ article, questions: [{ id }] }) => itemOf(article, id, random)).filter((item): item is HeardItem => item !== null),
    };
  });
  const [solved, setSolved] = useState<readonly Solved[]>([]);
  const [at, setAt] = useState(items.length > 0 ? -1 : 0);
  // 지금 듣는 동안 다음 세트의 음원을 받아 둔다.
  useEffect(() => {
    const next = sets[at + 1];
    if (next) void clipOf(next.article, next.from, next.to);
  }, [sets, at, clipOf]);

  if (at < 0) {
    return (
      <HeardScreen
        items={items} clipOf={clipOf} session={session} later={countOf(sets)} onClose={onClose}
        onDone={(answers) => {
          const mine = solvedItems(singles, answers);
          if (sets.length === 0) return onDone(mine);
          moveTo("push", () => {
            setSolved(mine);
            setAt(0);
          });
        }}
      />
    );
  }
  const task = sets[at];
  const isLast = at === sets.length - 1;
  return (
    <SetTurn
      key={task.group} task={task} clipOf={clipOf} session={session} onClose={onClose}
      at={at} total={sets.length} nextLabel={isLast ? "결과 보기" : "다음 세트"}
      onNext={(picks) => {
        const all = [...solved, ...solvedSet(task, picks)];
        if (isLast) return onDone(all);
        // 시험지를 넘기듯 다음 세트가 옆에서 들어온다.
        moveTo("push", () => {
          setSolved(all);
          setAt(at + 1);
        });
      }}
    />
  );
}

function SetTurn({
  task, clipOf, session, at, total, nextLabel, onNext, onClose,
}: {
  task: Task;
  clipOf: Listening["clipOf"];
  session: string;
  at: number;
  total: number;
  nextLabel: string;
  onNext: (picks: Picks) => void;
  onClose: () => void;
}) {
  const { player, problem, retry } = useClip(task, clipOf);
  if (problem) {
    return (
      <main className="quiz talk-set">
        <ListenProblem problem={problem} hasOld={false} />
        <div className="actions">
          <button type="button" onClick={onClose}>
            끝내기
          </button>
          <button type="button" className="primary" onClick={retry}>
            음원 다시 받기
          </button>
        </div>
      </main>
    );
  }
  return (
    <TalkSet
      article={task.article} part={task.part as 3 | 4} player={player} session={session} nextLabel={nextLabel}
      onNext={onNext} onClose={onClose}
    >
      {total > 1 && <Progress done={at} total={total} label={`${total}세트 중 ${at + 1}번째`} />}
    </TalkSet>
  );
}

/** 얼마나 풀었는지 보이는 막대 */
export function Progress({ done, total, label }: { done: number; total: number; label: string }) {
  return (
    <div className="track">
      <div className="track-bar" aria-hidden="true">
        <i data-kind="clean" style={{ flexGrow: done }} />
        <i data-kind="fresh" style={{ flexGrow: total - done }} />
      </div>
      <p>
        <b>{label}</b>
      </p>
    </div>
  );
}
