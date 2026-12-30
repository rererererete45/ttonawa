"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { SetupSkeleton } from "@/app/skeleton";
import { useWords } from "./words-context";

/** 로그인이 끝나면 보던 화면으로 돌아온다. 새 탭으로 열면 적던 내용이 남는다. */
export function SignInLink({ newTab = false }: { newTab?: boolean }) {
  const pathname = usePathname();
  return (
    <a
      className="button"
      href={`/signin?callbackUrl=${encodeURIComponent(pathname)}`}
      {...(newTab && { target: "_blank", rel: "noopener" })}
    >
      {newTab ? "새 탭에서 로그인하기" : "로그인하기"}
    </a>
  );
}

/** 단어를 아직 받지 못했거나, 새로 읽다 문제가 생겼을 때 보인다. waiting은 읽는 동안 보일 자리다. */
export function LoadStatus({ waiting }: { waiting?: ReactNode }) {
  const { data, loading, problem, refresh } = useWords();
  if (!data && (loading || !problem)) {
    return waiting === undefined ? <SetupSkeleton label="단어를 불러오는 중이에요" /> : waiting;
  }
  // 끊겼을 때는 기기에 있는 단어로 그대로 쓴다. 할 수 없는 일은 그 자리에서 알린다.
  if (!problem || (data && problem.kind === "offline")) return null;
  return (
    <div className="status problem" role="alert">
      <p>
        {problem.kind === "signed_out"
          ? "로그인이 만료됐어요. 다시 로그인해 주세요."
          : `단어를 읽지 못했어요. ${problem.message}`}
      </p>
      {data && <p>지금 보이는 단어는 마지막으로 읽은 내용이에요.</p>}
      {problem.kind === "signed_out" ? (
        <SignInLink />
      ) : (
        <button type="button" disabled={loading} onClick={() => void refresh()}>
          {loading ? "읽는 중…" : "다시 읽기"}
        </button>
      )}
    </div>
  );
}
