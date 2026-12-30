"use client";

import { useEffect, useState } from "react";
import { note, troubles } from "@/lib/errors";

/** 문제를 알릴 때 붙여 넣을 글. 단어, 기록, 이메일은 넣지 않는다. */
async function diagnosis(): Promise<string> {
  const worker = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
  const lines = [
    `또나와 ${process.env.APP_BUILD}`,
    `시각 ${new Date().toISOString()} (${Intl.DateTimeFormat().resolvedOptions().timeZone})`,
    `화면 ${window.innerWidth}×${window.innerHeight} ×${window.devicePixelRatio}, 설치한 앱 ${matchMedia("(display-mode: standalone)").matches}`,
    `인터넷 ${navigator.onLine}, 서비스 워커 ${worker?.active?.state ?? "없음"}${worker?.waiting ? " (새 버전 기다림)" : ""}`,
    navigator.userAgent,
    ...troubles().map(({ at, what, where }) => `- ${at} ${where} ${what}`),
  ];
  return lines.join("\n");
}

export function CopyDiagnosis() {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(await diagnosis());
            setState("copied");
          } catch {
            setState("failed");
          }
        }}
      >
        {state === "copied" ? "복사했어요" : "진단 정보 복사"}
      </button>
      <span className={state === "failed" ? undefined : "hidden"} role="status">
        {state === "copied" ? "진단 정보를 복사했어요." : state === "failed" ? "복사하지 못했어요. 다시 눌러 주세요." : ""}
      </span>
    </>
  );
}

/** 화면을 그리다 오류가 났을 때 빈 화면 대신 보인다. */
export function Trouble({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => note(error), [error]);
  return (
    <main className="cover">
      <div className="face">
        <h1 className="cover-title">화면을 그리다 문제가 생겼어요</h1>
        <p>푼 답은 이 기기에 남아 있어요. 다시 열어도 같은 문제가 나면 진단 정보를 복사해 알려 주세요.</p>
      </div>
      <button type="button" className="primary" onClick={retry}>
        다시 열기
      </button>
      <CopyDiagnosis />
    </main>
  );
}
