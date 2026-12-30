"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { Fold } from "@/app/fold";
import { keep, readKept } from "@/app/kept";
import { moveTo } from "@/app/motion";
import { usePractice } from "@/app/practice";
import { RecordStatus, useRecords } from "@/app/records";
import { ShallowLink } from "@/app/words/shallow-link";
import { clock } from "@/lib/clock";
import { planDrill, type DrillPlan, type PartPool } from "@/lib/listening/drill";
import {
  composeExam, examsOf, minutesOf, realSize, SIZES, type Exam, type Form, type MockTest,
} from "@/lib/listening/exam";
import { HEARD_KIND_NAMES, HEARD_TIPS, type HeardKind } from "@/lib/listening/kinds";
import type { Solved } from "@/lib/listening/solved";
import { countOf, type Task } from "@/lib/listening/tasks";
import type { ToeicPart } from "@/lib/listening/rules";
import { createRandom } from "@/lib/quiz/random";
import { kstDay } from "@/lib/time";
import { ExamRun } from "./exam-run";
import { newSeed, PartRun } from "./part-run";
import { PartResult } from "./part-result";
import { PART_NAMES, ScoreRows, scoreText } from "./scores";
import type { Listening } from "./use-listening";

/** 주소의 끝. `/listen/part-2`, `/listen/lc` */
export const FORMS: Record<string, Form> = { "part-1": 1, "part-2": 2, "part-3": 3, "part-4": 4, lc: "lc" };
export const formTitle = (form: Form): string => (form === "lc" ? "LC 모의시험" : `Part ${form} ${PART_NAMES[form]}`);

export type Pools = Record<ToeicPart, PartPool>;
type Mode = "drill" | "exam";
const MODE = "ttonawa.listen.mode";
/** 처음에 골라져 있는 문제 수 */
const FIRST: Record<Mode, Record<Form, number>> = {
  drill: { 1: 12, 2: 25, 3: 18, 4: 15, lc: 25 },
  exam: { 1: 6, 2: 25, 3: 39, 4: 30, lc: 25 },
};
/** 결과에서 약한 유형만 더 풀 때의 문제 수 */
const MORE = 10;

type Run =
  | { kind: "drill"; tasks: readonly Task[] }
  | { kind: "exam"; tasks: readonly Task[] }
  | { kind: "result"; solved: readonly Solved[]; session: string | null };

const watchOnline = (listener: () => void) => {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
};

/** 한 파트만 모아 풀거나 LC 전체를 시험처럼 푼다. 여러 교재의 문제를 섞어 낸다. */
export function PartPractice({ form, pools: all, tests, listening }: {
  form: Form;
  pools: Pools;
  /** 교재에 실린 모의고사. LC 전체를 볼 때만 고를 수 있다. */
  tests: readonly MockTest[];
  listening: Listening;
}) {
  const { clipOf, hasSound } = listening;
  const { heard } = usePractice();
  const { recorder, records: { entries, hasRead } } = useRecords();
  const online = useSyncExternalStore(watchOnline, () => navigator.onLine, () => true);
  const [run, setRun] = useState<Run | null>(null);
  const [mode, setMode] = useState<Mode>(() => (form === "lc" || readKept(MODE) === "exam" ? "exam" : "drill"));
  const [counts, setCounts] = useState(() => ({ drill: FIRST.drill[form], exam: FIRST.exam[form] }));
  const [kinds, setKinds] = useState<readonly HeardKind[]>([]);
  const [seed, setSeed] = useState(newSeed);
  const [pickedTest, setPickedTest] = useState<string | null>(null);
  const today = kstDay(clock.now());

  // 인터넷이 없으면 음원이 기기에 있는 문제에서만 고른다.
  const pools = useMemo((): Pools => {
    if (online) return all;
    const kept = (pool: PartPool): PartPool => ({ ...pool, tasks: pool.tasks.filter(({ article, from, to }) => hasSound(article, from, to)) });
    return { 1: kept(all[1]), 2: kept(all[2]), 3: kept(all[3]), 4: kept(all[4]) };
  }, [all, online, hasSound]);
  const part = form === "lc" ? 2 : form;
  const count = counts[mode];
  const plan = useMemo(
    () => planDrill({ ...pools[part], heard, today, count: counts.drill, kinds, random: createRandom(seed) }),
    [pools, part, heard, today, counts.drill, kinds, seed],
  );
  const exam = useMemo(
    () => mode !== "exam" ? [] : composeExam({
      tasks: [1, 2, 3, 4].flatMap((each) => pools[each as ToeicPart].tasks), heard, today, form, size: counts.exam, random: createRandom(seed),
    }),
    [mode, pools, heard, today, form, counts.exam, seed],
  );
  const usable = form !== "lc" ? [] : online
    ? tests : tests.filter((each) => each.tasks.every(({ article, from, to }) => hasSound(article, from, to)));
  const test = usable.find(({ unit }) => unit === pickedTest) ?? null;
  const exams = useMemo(() => examsOf(entries).filter((each) => each.form === form), [entries, form]);

  const close = () => moveTo("dismiss", () => {
    setRun(null);
    setSeed(newSeed());
  });
  if (run?.kind === "drill") {
    return (
      <PartRun
        key={seed} tasks={run.tasks} clipOf={clipOf} onClose={close}
        onDone={(solved) => setRun({ kind: "result", solved, session: null })}
      />
    );
  }
  if (run?.kind === "exam") {
    return (
      <ExamRun
        tasks={run.tasks} form={form} clipOf={clipOf} onClose={close}
        onDone={(solved, session) => setRun({ kind: "result", solved, session })}
      />
    );
  }
  if (run?.kind === "result") {
    return (
      <PartResult
        form={form} solved={run.solved} session={run.session} clipOf={clipOf} onClose={close}
        onAgain={() => moveTo("dismiss", () => {
          if (form !== "lc") setMode("drill");
          setRun(null);
          setSeed(newSeed());
        })}
        onKind={(at, kind) => {
          const next = newSeed();
          const { tasks } = planDrill({ ...pools[at], heard, today, count: MORE, kinds: [kind], random: createRandom(next) });
          moveTo(tasks.length > 0 ? "present" : "dismiss", () => {
            setSeed(next);
            setRun(tasks.length > 0 ? { kind: "drill", tasks } : null);
          });
        }}
      />
    );
  }

  const { study } = all[part];
  const tasks = test?.tasks ?? (mode === "exam" ? exam : plan.tasks);
  const size = countOf(tasks);
  return (
    <main className="quiz part-practice">
      <header>
        <ShallowLink className="back" href="/listen">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M14 6l-6 6 6 6" />
          </svg>
          목록
        </ShallowLink>
        <h1>{formTitle(form)}</h1>
        <p>
          {form === "lc"
            ? "네 파트를 실제 비율대로 이어서 풀어요."
            : study.solved === 0
              ? `모두 ${study.total}문제가 있어요.`
              : `${study.total}문제 중 ${study.solved}문제를 풀었어요. 맞힌 비율은 ${Math.round((1 - study.wrongs / study.answers) * 100)}%예요.`}
        </p>
      </header>
      <RecordStatus onlyLeft />
      <form
        className="setup"
        onSubmit={(event) => {
          event.preventDefault();
          if (size > 0) moveTo("present", () => setRun({ kind: mode, tasks }));
        }}
      >
        {form !== "lc" && (
          <div className="picks" role="group" aria-label="푸는 방법">
            {([["drill", "연습"], ["exam", "시험"]] as const).map(([each, label]) => (
              <button
                key={each} type="button" aria-pressed={mode === each}
                onClick={() => {
                  setMode(each);
                  keep(MODE, each);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {mode === "drill" ? <DrillPanel plan={plan} part={part} weakKinds={study.weakKinds} picked={kinds.length > 0} online={online} /> : <ExamPanel form={form} last={exams[0] ?? null} test={test} />}
        {!online && size > 0 && <p className="range-count">인터넷이 없어서 음원을 받아 둔 문제에서 골랐어요.</p>}
        {usable.length > 0 && (
          <fieldset className="choice">
            <legend>시험지</legend>
            <div className="picks many">
              {[null, ...usable].map((each) => (
                <label key={each?.unit ?? ""}>
                  <input
                    type="radio" name="test" className="hidden" checked={test === each}
                    onChange={() => setPickedTest(each?.unit ?? null)}
                  />
                  {each ? each.name : "섞은 문제"}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {!test && (
          <fieldset className="choice">
            <legend>문제 수</legend>
            <div className="picks">
              {SIZES[form].map((each) => (
                <label key={each}>
                  <input
                    type="radio" name="count" className="hidden" checked={count === each}
                    onChange={() => setCounts({ ...counts, [mode]: each })}
                  />
                  {each}
                  {mode === "exam" && each === realSize(form) && <small>실제</small>}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {mode === "drill" && <Kinds study={study} kinds={kinds} onChange={setKinds} />}
        {mode === "exam" && exams.length > 0 && (
          <Fold id="listen.scores" title="지난 시험" note={`${exams.length}번 봤어요`} startsOpen={false}>
            <ScoreRows exams={exams} />
          </Fold>
        )}
        <button type="submit" className="primary start" disabled={size === 0 || !recorder || !hasRead}>
          {!hasRead ? "기록을 확인하는 중이에요…" : size === 0 ? "지금 낼 문제가 없어요"
            : mode === "exam" ? `${size}문제 시험 시작 (약 ${minutesOf(tasks)}분)` : `${size}문제 풀기`}
        </button>
      </form>
    </main>
  );
}

const LEVEL_NAMES = { 1: "기초", 2: "중급", 3: "고급" } as const;

/** 어떤 문제를 왜 골랐는지 */
function DrillPanel({
  plan: { again, weak, fresh, old, waiting, level }, part, weakKinds, picked, online,
}: {
  plan: DrillPlan;
  part: ToeicPart;
  weakKinds: readonly HeardKind[];
  /** 유형을 직접 골랐는가 */
  picked: boolean;
  online: boolean;
}) {
  const rows = [
    { name: "전에 틀린 문제", count: again, note: waiting > again ? `다시 풀 날이 된 문제는 모두 ${waiting}개예요` : "" },
    { name: "약한 유형 더 풀기", count: weak, note: weakKinds.map((kind) => HEARD_KIND_NAMES[kind]).join(", ") },
    { name: picked ? "고른 유형의 새 문제" : "새 문제", count: fresh, note: `지금은 ${LEVEL_NAMES[level]} 문제를 많이 내요` },
    { name: "오래전에 푼 문제", count: old, note: "" },
  ].filter(({ count }) => count > 0);
  if (rows.length === 0) {
    return (
      <div className="plan panel">
        <h2>오늘은 모두 풀었어요</h2>
        <p>
          {!online ? "인터넷에 연결되면 다른 문제를 낼 수 있어요."
            : picked ? "다른 유형을 골라 보세요. 같은 문제는 내일부터 다시 풀 수 있어요."
              : "소리를 외워서 맞히지 않게, 같은 문제는 내일부터 다시 내요."}
        </p>
      </div>
    );
  }
  return (
    <div className="plan panel">
      <h2>이런 문제를 골랐어요</h2>
      <p>
        {part <= 2 ? "여러 교재의 문제를 섞었어요. 풀 때마다 바로 채점해요." : "문제를 먼저 읽고 들어요. 한 세트마다 바로 채점해요."}
      </p>
      <ul>
        {rows.map(({ name, count, note }) => (
          <li key={name}>
            <span>
              {name}
              {note && <small>{note}</small>}
            </span>{" "}
            <b>{count}개</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ExamPanel({ form, last, test }: { form: Form; last: Exam | null; test: MockTest | null }) {
  const seconds = form === "lc" ? "Part 1과 2는 5초, Part 3과 4는 한 세트에 36초" : form <= 2 ? "5초" : "한 세트에 36초";
  return (
    <div className="plan panel">
      <h2>{last ? <>지난번 <strong>{scoreText(last.parts) ?? `${last.total}문제 중 ${last.right}개`}</strong></> : "실제 시험처럼 풀어요"}</h2>
      <ul className="rules">
        <li>
          <span>한 번만 들려드려요. 답할 시간은 {seconds}예요.</span>
        </li>
        <li>
          <span>{form === 1 ? "채점은 끝난 뒤에 해요." : "채점은 끝난 뒤에 하고, 25문제 넘게 풀면 LC 예상 점수를 알려드려요."}</span>
        </li>
        <li>
          <span>
            {!test ? "점수가 부풀지 않게 풀어 본 적 없는 문제부터 내요."
              : test.isOpened ? "풀어 본 시험지예요. 답이 기억나면 점수가 실력보다 높게 나와요."
                : "교재의 모의고사를 처음부터 차례대로 풀어요."}
          </span>
        </li>
      </ul>
    </div>
  );
}

function Kinds({
  study: { kinds: list, weakKinds }, kinds, onChange,
}: {
  study: PartPool["study"];
  kinds: readonly HeardKind[];
  onChange: (kinds: readonly HeardKind[]) => void;
}) {
  return (
    <Fold
      id="listen.kinds" title="유형 고르기" startsOpen={false}
      note={kinds.length > 0 ? kinds.map((kind) => HEARD_KIND_NAMES[kind]).join(", ") : weakKinds.length > 0 ? `약한 유형 ${weakKinds.length}개` : "추천대로"}
    >
      <ul className="kind-rows cells">
        {list.filter(({ total }) => total > 0).map(({ kind, total, solved, wrongs, isWeak }) => (
          <li key={kind}>
            <label>
              <input
                type="checkbox" className="tick" checked={kinds.includes(kind)}
                onChange={() => onChange(kinds.includes(kind) ? kinds.filter((each) => each !== kind) : [...kinds, kind])}
              />
              <b>{HEARD_KIND_NAMES[kind]}</b>
              <span>
                {solved === 0 ? `${total}문제` : `${total}문제, ${solved}번 풀고 ${wrongs}번 틀림`}
                {isWeak && <em> 약해요</em>}
              </span>
              {isWeak && <span>{HEARD_TIPS[kind]}</span>}
            </label>
          </li>
        ))}
      </ul>
    </Fold>
  );
}
