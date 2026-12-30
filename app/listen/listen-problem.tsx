"use client";

import { SignInLink } from "@/app/words/load-status";
import type { Problem } from "./use-listening";

export function ListenProblem({
  problem, hasOld, onRetry,
}: {
  problem: Problem | null;
  /** 기기에 있던 것을 보여 주고 있는가 */
  hasOld: boolean;
  onRetry?: () => void;
}) {
  // 정말 인터넷이 없으면 있는 것으로 조용히 쓴다. 연결돼 있는데 받지 못했으면 옛것이라고 알려야 한다.
  if (!problem || (problem.kind === "offline" && hasOld && !navigator.onLine)) return null;
  return (
    <div className="problem" role="alert">
      <p>
        {problem.kind === "signed_out"
          ? "로그인이 만료됐어요."
          : problem.kind === "offline"
            ? hasOld ? "새 목록을 받지 못했어요." : "이 기기에 저장된 것이 없어요. 인터넷에 연결되면 받아요."
            : problem.message}
        {hasOld && " 지금 보이는 것은 전에 받아 둔 목록이에요."}
      </p>
      {problem.kind === "signed_out" ? <SignInLink /> : onRetry && (
        <button type="button" onClick={onRetry}>
          다시 받기
        </button>
      )}
    </div>
  );
}
