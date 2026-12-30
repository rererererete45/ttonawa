"use client";

import { useMemo, useState, type CSSProperties } from "react";
import { usePractice } from "@/app/practice";
import { usePracticePlan } from "@/app/practice-plan";
import { useRecords } from "@/app/records";
import { useToday } from "@/app/study";
import { Switch } from "@/app/switch";
import { addedLabel } from "@/lib/added";
import type { Run } from "@/lib/logs/entry";
import { kindStats } from "@/lib/practice/kinds";
import { whyOf, type PracticePick, type PracticePlan } from "@/lib/practice/plan";
import { dayOf, KIND_NAMES, type Kind, type Question } from "@/lib/practice/rules";
import { dayProgress, inDay, missedQuestions, ofKinds, setsIn } from "@/lib/practice/select";
import { dayLabel } from "@/lib/time";

type Scope = "plan" | "day" | "kind" | "wrong";
const COUNTS = [10, 20, 30, 0];
/** 처음에 골라져 있는 문제 수 */
const FIRST_COUNT = 20;

/** 문제를 받은 뒤에 브라우저에서만 그린다. */
export function PracticeSetup({
  questions, onStart,
}: {
  questions: readonly Question[];
  onStart: (picks: readonly PracticePick[], scope: Run["scope"]) => void;
}) {
  const { history } = usePractice();
  const today = useToday();
  const { plan, state } = usePracticePlan();
  const [scope, setScope] = useState<Scope>("plan");
  const sets = useMemo(() => setsIn(questions), [questions]);
  const [pickedSet, setPickedSet] = useState<string | null>(null);
  const [pickedDay, setPickedDay] = useState<number | null>(null);
  const [onlyNew, setOnlyNew] = useState(true);
  const [kinds, setKinds] = useState<readonly Kind[]>([]);
  const [count, setCount] = useState(FIRST_COUNT);

  const set = pickedSet ?? sets[0] ?? "";
  const days = useMemo(() => dayProgress(questions, history, set), [questions, history, set]);
  const stats = useMemo(() => kindStats(questions, history), [questions, history]);
  const missed = useMemo(
    () => (today ? missedQuestions(questions, history, today) : []),
    [questions, history, today],
  );

  const day = pickedDay ?? days.find(({ solved, total }) => solved < total)?.day ?? days[0]?.day ?? 1;
  const { solved, total, rights } = days.find((each) => each.day === day) ?? { solved: 0, total: 0, rights: 0 };
  const partly = solved > 0 && solved < total;
  const candidates = {
    plan: [],
    day: inDay(questions, day, set).filter(({ question_id }) => !(partly && onlyNew && history.has(question_id))),
    kind: kinds.length > 0 ? ofKinds(questions, history, kinds) : [],
    wrong: missed,
  }[scope];
  const chosen = scope === "day" || count === 0 ? candidates : candidates.slice(0, count);

  const counts = (
    <fieldset className="choice">
      <legend>문제 수</legend>
      <div className="picks">
        {COUNTS.map((each) => (
          <label key={each}>
            <input
              type="radio" name="count" className="hidden"
              checked={count === each} onChange={() => setCount(each)}
            />
            {each || "전체"}
          </label>
        ))}
      </div>
    </fieldset>
  );

  return (
    <form
      className="setup"
      onSubmit={(event) => {
        event.preventDefault();
        if (scope === "plan") {
          if (state === "ready") onStart(plan?.picks ?? [], "today");
        }
        else if (today) {
          onStart(
            chosen.map((question) => ({ question, why: whyOf(question, history, today) })),
            scope === "wrong" ? "wrong" : "range",
          );
        }
      }}
    >
      <fieldset className="choice">
        <legend className="hidden">범위</legend>
        <div className="picks">
          {([["plan", "오늘"], ["day", "Day"], ["kind", "유형"], ["wrong", `틀림 ${missed.length}`]] as const).map(
            ([each, label]) => (
              <label key={each}>
                <input
                  type="radio" name="scope" className="hidden"
                  checked={scope === each} onChange={() => setScope(each)}
                />
                {label}
              </label>
            ),
          )}
        </div>
      </fieldset>

      {scope === "plan" && (plan ? <TodayPlan plan={plan} /> : <Waiting unread={state === "unread"} />)}

      {scope === "day" && sets.length > 1 && (
        <fieldset className="choice">
          <legend>문제집</legend>
          <div className="picks many">
            {sets.map((each) => (
              <label key={each}>
                <input
                  type="radio" name="set" className="hidden" checked={set === each}
                  onChange={() => {
                    setPickedSet(each);
                    setPickedDay(null);
                  }}
                />
                {addedLabel(each) || "기본"}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {scope === "day" && (
        <fieldset className="choice">
          <legend>Day</legend>
          <div className="day-grid">
            {days.map((each) => (
              <label key={each.day} data-done={each.solved === each.total}>
                <input
                  type="radio" name="day" className="hidden"
                  checked={each.day === day} onChange={() => setPickedDay(each.day)}
                />
                <span className="hidden">Day </span>
                {each.day}
                <span className="hidden">
                  , {each.total}문제 중 {each.solved}문제 풀었음
                </span>
                <i aria-hidden="true" style={{ "--length": each.total ? each.solved / each.total : 0 } as CSSProperties} />
              </label>
            ))}
          </div>
          <p className="range-count" role="status">
            {solved === 0
              ? `Day ${day}은 ${total}문제예요.${set ? "" : " 모든 유형이 섞여 있어요."}`
              : `Day ${day}의 ${total}문제 중 ${solved}문제를 풀어 ${rights}문제를 한 번에 맞혔어요.`}
          </p>
          {partly && (
            <div className="cells">
              <Switch label="안 푼 문제만" on={onlyNew} onChange={setOnlyNew} />
            </div>
          )}
        </fieldset>
      )}

      {scope === "kind" && (
        <>
          <fieldset className="choice">
            <legend>유형</legend>
            <ul className="kind-rows cells">
              {stats.list.filter(({ total: all }) => all > 0).map(({ kind, total: all, solved: done, wrongs, isWeak }) => (
                <li key={kind}>
                  <label>
                    <input
                      type="checkbox"
                      className="tick"
                      checked={kinds.includes(kind)}
                      onChange={() =>
                        setKinds((before) =>
                          before.includes(kind) ? before.filter((each) => each !== kind) : [...before, kind])
                      }
                    />
                    <b>{KIND_NAMES[kind]}</b>
                    <span>
                      {done === 0 ? `${all}문제` : `${all}문제 중 ${done}문제 풀고 ${wrongs}문제 틀림`}
                      {isWeak && <em> 약해요</em>}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
          {counts}
        </>
      )}

      {scope === "wrong" &&
        (missed.length === 0 ? (
          <div className="empty-note panel">
            <h2>다시 풀 문제가 없어요</h2>
            <p>틀린 문제가 여기에 모여요. 서로 다른 날에 두 번 맞히면 빠져요.</p>
          </div>
        ) : (
          <>
            <p className="range-count">
              서로 다른 날에 두 번 맞히면 빠져요. 답을 외워서 맞히지 않게, 추천은 틀린 지 3일 뒤와 다시 맞힌 지
              10일 뒤에 내요.
            </p>
            {counts}
          </>
        ))}

      {scope === "plan" ? (
        <button type="submit" className="primary start" disabled={state !== "ready" || !plan || plan.picks.length === 0}>
          {state === "checking"
            ? "다른 기기의 기록을 확인하는 중…"
            : !plan || plan.done === 0 ? "시작하기" : plan.left === 0 ? `${plan.picks.length}문제 더 풀기` : "이어서 풀기"}
        </button>
      ) : (
        !(scope === "wrong" && missed.length === 0) && (
          <button type="submit" className="primary start" disabled={chosen.length === 0}>
            {scope === "kind" && kinds.length === 0 ? "유형을 골라 주세요" : `${chosen.length}문제 풀기`}
          </button>
        )
      )}
    </form>
  );
}

/** 오늘 몫과 까닭 */
function TodayPlan({ plan }: { plan: PracticePlan }) {
  const { done, left, picks, weakKinds, waiting, unsolved, goal, finishOn } = plan;
  const finished = left === 0;
  const of = (kind: PracticePick["why"]["kind"]) => picks.filter(({ why }) => why.kind === kind);
  const [fresh, weak, again] = [of("day"), of("weak"), of("again")];
  const names = [...new Set(fresh.map(({ question }) => dayOf(question)))];
  const [first, last] = [fresh[0]?.question, fresh.at(-1)?.question];
  if (picks.length === 0) {
    return (
      <div className="plan panel">
        <h2>지금 낼 문제가 없어요</h2>
        <p>
          {waiting === 0 && unsolved === 0
            ? "모든 문제를 풀었고, 다시 풀 날이 된 문제도 없어요. Day나 유형을 골라 다시 풀 수 있어요."
            : "Day나 유형을 골라 풀 수 있어요."}
        </p>
      </div>
    );
  }
  return (
    <div className="plan panel">
      <h2>{finished ? "오늘 몫을 마쳤어요" : <>오늘 남은 문제 <strong>{left}개</strong></>}</h2>
      <p>
        {finished
          ? `오늘 ${done}문제를 풀었어요. 더 풀면 이런 문제가 나와요.`
          : done > 0 ? `오늘 ${done}문제를 풀었어요.` : "이런 문제를 골랐어요."}
      </p>
      <ul>
        {fresh.length > 0 && (
          <li>
            <span>
              {names.length === 1 ? names[0] : first.set === last!.set ? `${names[0]}~${last!.day}` : `${names[0]}, ${names.at(-1)}`} 새 문제
            </span> <b>{fresh.length}개</b>
          </li>
        )}
        {weak.length > 0 && (
          <li>
            <span>
              약한 유형 먼저 풀기
              <small>{weakKinds.filter((kind) => weak.some(({ question }) => question.kind === kind)).map((kind) => KIND_NAMES[kind]).join(", ")}</small>
            </span>{" "}
            <b>{weak.length}개</b>
          </li>
        )}
        {again.length > 0 && (
          <li>
            <span>
              전에 틀린 문제
              {waiting > again.length && <small>다시 풀 날이 된 문제는 모두 {waiting}개예요</small>}
            </span>{" "}
            <b>{again.length}개</b>
          </li>
        )}
      </ul>
      {finishOn && (
        <p>
          안 푼 문제가 {unsolved}개예요. 하루에 새 문제 {goal}개씩 풀면 {dayLabel(finishOn)}에 모두 풀어요.
        </p>
      )}
    </div>
  );
}

function Waiting({ unread }: { unread: boolean }) {
  const { recorder } = useRecords();
  return unread ? (
    <div className="plan panel">
      <h2>아직 기록을 읽지 못했어요</h2>
      <p>시트의 기록을 한 번 읽어야 무엇을 풀었는지 알 수 있어요.</p>
      <button type="button" onClick={() => void recorder?.sync()}>
        다시 읽기
      </button>
    </div>
  ) : (
    <p className="status" role="status">
      오늘 풀 문제를 고르는 중이에요…
    </p>
  );
}
