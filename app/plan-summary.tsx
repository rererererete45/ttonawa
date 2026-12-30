"use client";

import { summarize, type Plan } from "@/lib/study/today";
import type { Language } from "@/lib/languages";
import { useLanguage } from "./language";
import { useRecords } from "./records";
import { RowBones, Skeleton } from "./skeleton";
import type { PlanState } from "./study";

/** 단어 하나에 드는 시간(초). 외운 것이 확인될 때까지 다시 묻는 것까지 넣었다. */
const SECONDS = {
  en: { new: 10, review: 10, check: 6 },
  // 처음 보는 일본어는 읽기와 뜻을 모두 외워야 해서 오래 걸린다.
  ja: { new: 20, review: 8, check: 6 },
};
export function minutesOf({ waiting, left }: Plan, language: Language): number {
  const { new: fresh, review, check } = SECONDS[language];
  const seconds = waiting.slice(0, left).reduce(
    (sum, { reason: { kind } }) => sum + (kind === "new" ? fresh : kind === "check" ? check : review), 0,
  );
  return Math.max(1, Math.round(seconds / 60));
}

/** 오늘 외운 수. 자꾸 틀려 내일로 넘긴 것은 외운 것으로 세지 않는다. */
export const memorizedText = ({ done, later }: Plan): string =>
  `오늘 단어 ${done - later}개를 외웠어요.${later > 0 ? ` ${later}개는 자꾸 헷갈려서 내일 다시 물어볼게요.` : ""}`;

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
  const language = useLanguage();
  const { goal, done, left, waiting, picks } = plan;
  const finished = left === 0;
  return (
    <div className="plan panel">
      <h2>{finished ? "오늘 몫을 마쳤어요" : <>오늘 남은 단어 <strong>{left}개</strong></>}</h2>
      <p>
        {finished
          ? memorizedText(plan)
          : done > 0 ? `${goal}개 중 ${done}개를 외웠어요. 약 ${minutesOf(plan, language)}분 남았어요.` : `약 ${minutesOf(plan, language)}분 걸려요.`}
      </p>
      {picks.length === 0 ? (
        <NothingLeft />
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

/** 새 단어도 복습할 단어도 없을 때 */
export const NothingLeft = () => (
  <p>
    {useLanguage() === "ja"
      ? "커리큘럼의 단어를 모두 봤어요. 복습할 날이 되면 다시 나와요."
      : "지금 낼 단어가 없어요. 설정에서 책을 더 고르면 새 단어가 나와요."}
  </p>
);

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
