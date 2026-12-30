"use client";

import { summarize, type Plan } from "@/lib/study/today";
import { useRecords } from "./records";
import { RowBones, Skeleton } from "./skeleton";
import type { PlanState } from "./study";

/** 단어 하나에 드는 시간(초). 틀려서 다시 푸는 것까지 넣은, 실제 기록에서 잰 값이다. */
const SECONDS = 6;
export const minutesOf = (count: number): number => Math.max(1, Math.round((count * SECONDS) / 60));

/** 시작하는 단추의 이름. 한 묶음이 남은 것보다 적으면 몇 개인지 적는다. */
export function startLabel({ left, done, picks }: Plan): string {
  if (left === 0) return `${picks.length}개 더 풀기`;
  if (picks.length < left) return `${picks.length}개 ${done > 0 ? "이어서 " : ""}풀기`;
  return done > 0 ? "이어서 풀기" : "시작하기";
}

/** 밀린 복습 때문에 새 단어를 줄였으면 알려 준다. */
export function PaceNotice({ plan: { fresh, left } }: { plan: Plan }) {
  if (fresh === "all" || left === 0) return null;
  return (
    <p className="plan-notice">
      {fresh === "half"
        ? "복습이 밀려서 새 단어를 반으로 줄였어요."
        : "복습이 많이 밀려서 오늘은 새 단어를 쉬어요. 복습이 줄면 다시 나와요."}
    </p>
  );
}

/** 오늘 몫과 까닭. 답을 미리 알려 주지 않게 단어는 보여 주지 않고 수만 보인다. */
export function PlanSummary({ plan }: { plan: Plan }) {
  const { goal, done, left, waiting, picks } = plan;
  const finished = left === 0;
  return (
    <div className="plan panel">
      <h2>{finished ? "오늘 몫을 마쳤어요" : <>오늘 남은 단어 <strong>{left}개</strong></>}</h2>
      <p>
        {finished
          ? `오늘 단어 ${done}개를 봤어요.`
          : done > 0 ? `${goal}개 중 ${done}개를 봤어요. 약 ${minutesOf(left)}분 남았어요.` : `약 ${minutesOf(left)}분 걸려요.`}
      </p>
      {picks.length === 0 ? (
        <p>지금 낼 단어가 없어요. 설정에서 책을 더 고르면 새 단어가 나와요.</p>
      ) : (
        <ul aria-label={finished ? "더 풀면 나올 단어" : "오늘 남은 단어"}>
          {summarize(waiting).map(({ kind, label, count }) => (
            <li key={kind}>
              <span>{label}</span> <b>{count}개</b>
            </li>
          ))}
        </ul>
      )}
      <PaceNotice plan={plan} />
    </div>
  );
}

/** 추천을 아직 만들 수 없을 때 */
export function PlanWaiting({ state }: { state: PlanState["state"] }) {
  const { recorder } = useRecords();
  if (state === "ready" || state === "checking") return null;
  return state === "loading" ? (
    <Skeleton label="오늘의 추천을 준비하는 중이에요">
      <RowBones count={4} />
    </Skeleton>
  ) : (
    <div className="plan panel">
      <h2>아직 기록을 읽지 못했어요</h2>
      <p>시트의 기록을 한 번 읽어야 오늘의 추천을 만들 수 있어요.</p>
      <button type="button" onClick={() => void recorder?.sync()}>
        다시 읽기
      </button>
    </div>
  );
}
