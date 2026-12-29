"use client";

import { SignInLink } from "@/app/words/load-status";
import type { Problem } from "./use-listening";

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
