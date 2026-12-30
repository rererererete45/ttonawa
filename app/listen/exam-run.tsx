"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLeaveGuard } from "@/app/leave-guard";
import { moveTo } from "@/app/motion";
import { useRecords } from "@/app/records";
import { clock } from "@/lib/clock";
import { ANSWER_SECONDS, examSession, READ_SECONDS, type Form } from "@/lib/listening/exam";
import { heardEntry, itemOf, setEntries, type HeardItem, type Picks } from "@/lib/listening/heard";
import { solvedSet, type Solved } from "@/lib/listening/solved";
import { countOf, type Task } from "@/lib/listening/tasks";
import { isRight } from "@/lib/listening/rules";
import { deviceOf } from "@/lib/logs/entry";
import { holdLock, QUIZ_LOCK } from "@/lib/offline/pages";
import { LETTERS } from "@/lib/practice/rules";
import { createRandom } from "@/lib/quiz/random";
import { createStopwatch } from "@/lib/quiz/stopwatch";
import { askOf, lettersOf, Waves } from "./heard-round";
import { ListenProblem } from "./listen-problem";
import { newSeed, Progress } from "./part-run";
import { Asked } from "./talk-set";
import type { Listening } from "./use-listening";
import { useClip, usePlaying } from "./use-player";

const LEAVE = {
  title: "시험을 그만둘까요?",
  text: "푼 문제는 기록에 남지만 점수는 나오지 않아요.",
  stay: "계속 풀기",
  go: "그만두기",
};
/** 한 파트의 첫 문제를 들려주기 전에 어떤 파트인지 읽을 시간(초) */
const LEAD_SECONDS = 3;
/** Part 1과 2에서 답을 고르고 다음으로 넘어갔을 때 잠깐 쉬는 시간(초) */
const GAP_SECONDS = 0.8;
/** 함께 받는 음원의 수 */
const LOADERS = 3;

/**
 * 실제 시험처럼 푼다. 한 번만 들려주고, 답할 시간이 지나면 다음으로 넘어가고, 맞았는지는 끝나야 알려 준다.
 * Part 3과 4에서 일찍 고르면 남은 시간에 다음 세트를 미리 읽을 수 있다. 실제 시험에서 점수를 가르는 버릇이다.
 */
export function ExamRun({
  tasks, form, clipOf, onDone, onClose,
}: {
  tasks: readonly Task[];
  form: Form;
  clipOf: Listening["clipOf"];
  onDone: (solved: readonly Solved[], session: string) => void;
  onClose: () => void;
}) {
  const total = countOf(tasks);
  const [{ items, run }] = useState(() => {
    const random = createRandom(newSeed());
    return {
      items: tasks.map(({ article, part, questions: [{ id }] }) => (part <= 2 ? itemOf(article, id, random) : null)),
      run: {
        session_id: examSession(form, total, crypto.randomUUID()), scope: "range" as const, device: deviceOf(navigator.userAgent),
      },
    };
  });
  const { recorder } = useRecords();
  const [at, setAt] = useState(0);
  const [lead, setLead] = useState(tasks[0].part <= 2 ? LEAD_SECONDS : READ_SECONDS);
  const solved = useRef<readonly Solved[]>([]);
  const { dialog, leave } = useLeaveGuard(true, LEAVE, onClose);

  useEffect(() => {
    const release = holdLock(QUIZ_LOCK);
    return () => {
      release();
      void recorder?.sync();
    };
  }, [recorder]);
  useAwake();
  // 시험 도중에 끊기지 않게 처음부터 차례로 모두 받아 둔다.
  useEffect(() => {
    let stopped = false;
    const queue = [...tasks];
    const load = async () => {
      for (let next = queue.shift(); next && !stopped; next = queue.shift()) await clipOf(next.article, next.from, next.to);
    };
    for (let index = 0; index < LOADERS; index += 1) void load();
    return () => void (stopped = true);
  }, [tasks, clipOf]);

  const task = tasks[at];
  const finish = (picks: Picks, ms: number, secondsLeft: number) => {
    const { part, questions, article } = task;
    const item = items[at];
    if (item) {
      const picked = picks[0] ?? null;
      const correct = isRight(item, picked);
      recorder?.record(heardEntry({ item, picked, correct, attempt: 1, ms }, run, clock.now(), crypto.randomUUID()));
      solved.current = [...solved.current, { task, ...questions[0], picked, correct }];
    } else {
      setEntries(part as 3 | 4, article.questions, picks, ms, run, clock.now(), () => crypto.randomUUID())
        .forEach((entry) => recorder?.record(entry));
      solved.current = [...solved.current, ...solvedSet(task, picks)];
    }
    const next = tasks[at + 1];
    if (!next) return onDone(solved.current, run.session_id);
    const isNewPart = next.part !== part;
    const go = () => {
      setLead(next.part <= 2 ? (isNewPart ? LEAD_SECONDS : GAP_SECONDS) : isNewPart ? READ_SECONDS : secondsLeft);
      setAt(at + 1);
    };
    // 카드 한 장짜리 문제는 카드가 바뀌는 움직임이 따로 있다.
    if (next.part <= 2) go();
    else moveTo("push", go);
  };
  const done = countOf(tasks.slice(0, at));
  const last = done + task.questions.length;
  return (
    <>
      <Turn
        key={at} task={task} item={items[at]} lead={lead} clipOf={clipOf} isLast={at === tasks.length - 1}
        label={`${total}문제 중 ${task.questions.length > 1 ? `${done + 1}~${last}` : last}번`} done={done} total={total}
        onQuit={() => leave(onClose)} onFinish={finish}
      />
      {dialog}
    </>
  );
}

type Stage = "wait" | "hear" | "answer" | "cut";

function Turn({
  task, item, lead, clipOf, label, done, total, isLast, onFinish, onQuit,
}: {
  task: Task;
  /** Part 1과 2의 문제. 세트면 null */
  item: HeardItem | null;
  /** 들려주기 전에 기다릴 시간(초) */
  lead: number;
  clipOf: Listening["clipOf"];
  label: string;
  done: number;
  total: number;
  isLast: boolean;
  onFinish: (picks: Picks, ms: number, secondsLeft: number) => void;
  onQuit: () => void;
}) {
  const { article, part, from, to, questions } = task;
  const { player, problem, retry } = useClip(task, clipOf);
  const playing = usePlaying(player);
  const [picks, setPicks] = useState<Picks>(() => questions.map(() => null));
  const [stage, setStage] = useState<Stage>("wait");
  const [watch] = useState(() => createStopwatch(() => performance.now()));
  const pickedAt = useRef(0);
  const [until, setUntil] = useState(() => performance.now() + lead * 1000);

  const hear = useCallback(async () => {
    if (!player) return;
    setStage("hear");
    watch.restart();
    player.setRate(1);
    const heard = await player.play(from, to);
    // 전화가 오거나 이어폰이 빠져 멈추면 답할 시간을 재지 않고 다시 들려준다.
    setStage(heard ? "answer" : "cut");
    setUntil(performance.now() + ANSWER_SECONDS[part] * 1000);
  }, [player, watch, from, to, part]);

  // 정한 시간이 지났고 음원도 받았으면 들려준다.
  useEffect(() => {
    if (stage !== "wait" || !player) return;
    const timer = setTimeout(() => void hear(), Math.max(0, until - performance.now()));
    return () => clearTimeout(timer);
  }, [stage, player, until, hear]);

  const finish = useRef(() => undefined as void);
  const isSent = useRef(false);
  useEffect(() => {
    finish.current = () => {
      // 다음 화면으로 넘어가는 사이에 한 번 더 눌러도 답은 한 번만 적는다.
      if (isSent.current) return;
      isSent.current = true;
      player?.stop();
      onFinish(picks, pickedAt.current || watch.read(), Math.max(0, (until - performance.now()) / 1000));
    };
  });
  useEffect(() => {
    if (stage !== "answer") return;
    const timer = setTimeout(() => finish.current(), Math.max(0, until - performance.now()));
    return () => clearTimeout(timer);
  }, [stage, until]);

  const pick = (question: number, choice: number) => {
    pickedAt.current = stage === "wait" ? 0 : watch.read();
    setPicks(picks.map((each, index) => (index === question ? choice : each)));
  };
  const count = item ? lettersOf(item) || item.options.length : 0;
  const canGo = stage === "answer" && !picks.includes(null);
  const keys = useRef<(event: KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    keys.current = (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing || event.repeat || event.shiftKey) return;
      const target = event.target as HTMLElement;
      if (target.closest("dialog")) return;
      if (event.key === "Enter" && canGo && !target.closest("a, button")) return finish.current();
      const key = /^(?:Digit|Numpad)([1-4])$|^Key([A-D])$/.exec(event.code);
      const choice = !key ? -1 : key[1] ? Number(key[1]) - 1 : LETTERS.indexOf(key[2] as (typeof LETTERS)[number]);
      if (item && choice >= 0 && choice < count) pick(0, choice);
    };
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => keys.current(event);
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const top = (
    <header>
      <Progress done={done} total={total} label={label} />
      <button type="button" onClick={onQuit}>
        그만두기
      </button>
    </header>
  );
  if (problem) {
    return (
      <main className="quiz round heard exam">
        {top}
        <div className="answer">
          <ListenProblem problem={problem} hasOld={false} />
          <button type="button" onClick={retry}>
            음원 다시 받기
          </button>
        </div>
      </main>
    );
  }
  const left = <Countdown key={until} until={until} />;
  const clockText = !player ? "음원을 받는 중이에요…"
    : stage === "wait" ? (item ? "곧 들려드려요" : <>문제를 미리 읽으세요. {left}초 뒤에 들려드려요</>)
      : stage === "hear" ? "듣는 중이에요. 한 번만 들려드려요"
        : stage === "cut" ? "소리가 끊겼어요" : <>답할 시간 {left}초</>;
  const footer = (
    <>
      <p className="exam-clock" data-hurry={stage === "answer" && item !== null} role={stage === "cut" ? "alert" : undefined}>
        {clockText}
      </p>
      {stage === "cut" ? (
        <button type="button" className="primary" onClick={() => void hear()}>
          다시 듣기
        </button>
      ) : stage === "wait" && !item ? (
        <button type="button" disabled={!player} onClick={() => void hear()}>
          바로 듣기
        </button>
      ) : (
        <button type="button" className={canGo ? "primary" : undefined} disabled={stage !== "answer"} onClick={() => finish.current()}>
          {isLast ? "채점하기" : item ? "다음" : "다음 세트 미리 읽기"}
        </button>
      )}
    </>
  );

  if (!item) {
    return (
      <main className="quiz talk-set exam">
        {top}
        <p className="hint">Part {part}</p>
        <ol className="talk-questions">
          {article.questions.map((question, index) => (
            <Asked
              key={question.line_id} question={question} at={index} article={article} picked={picks[index]} done={false} now={-1}
              onPick={(choice) => pick(index, choice)} onPlay={() => undefined}
            />
          ))}
        </ol>
        <footer>{footer}</footer>
      </main>
    );
  }
  const letters = lettersOf(item);
  return (
    <main className="quiz round heard exam">
      {top}
      <div className="deck">
        <div className="card">
          <div className="face paper">
            <p className="kind">Part {part}</p>
            <p className="ask">{askOf(item)}</p>
            {item.scene && <p className="scene">{item.scene}</p>}
            <Waves item={item} now={playing.line} />
          </div>
        </div>
      </div>
      <div className="answer">
        <ol className={letters ? "options letters" : "options meanings"} data-count={letters || undefined} role="radiogroup" aria-label="보기">
          {Array.from({ length: count }, (_, choice) => (
            <li key={choice} role="none">
              <button type="button" role="radio" aria-checked={picks[0] === choice} data-picked={picks[0] === choice} onClick={() => pick(0, choice)}>
                {letters ? <span className="number">{LETTERS[choice]}</span> : <span>{item.options[choice]}</span>}
              </button>
            </li>
          ))}
        </ol>
        {footer}
      </div>
    </main>
  );
}

/** until까지 남은 시간(초). 올림해서 마지막 1초도 1로 보인다. 시각이 바뀌면 key로 새로 만든다. */
function Countdown({ until }: { until: number }) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(performance.now()), 200);
    return () => clearInterval(timer);
  }, []);
  return Math.max(0, Math.ceil((until - now) / 1000));
}

/** 듣기만 하는 동안 화면이 꺼지면 소리도 멈춘다. 시험을 보는 동안에는 켜 둔다. */
function useAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let stopped = false;
    const ask = async () => {
      if (document.visibilityState !== "visible") return;
      const next = await navigator.wakeLock?.request("screen").catch(() => null);
      if (stopped) void next?.release();
      else lock = next ?? null;
    };
    void ask();
    // 다른 앱에 다녀오면 풀려 있다.
    document.addEventListener("visibilitychange", ask);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", ask);
      void lock?.release();
    };
  }, []);
}
