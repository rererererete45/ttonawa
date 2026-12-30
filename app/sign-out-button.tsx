"use client";

import { signOut } from "next-auth/react";
import { useRef, useState } from "react";
import { forgetDevice } from "@/lib/offline/browser";
import { RecordStatus, useRecords } from "./records";

/** 못 올린 기록이 있으면 먼저 올리도록 안내한다 (명세서 12장). */
export function SignOutButton() {
  const { records, recorder } = useRecords();
  const box = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<"sign_out" | "forget" | null>(null);

  async function leave() {
    setFailed(null);
    let url: string;
    try {
      ({ url } = await signOut({ redirect: false, callbackUrl: "/signin" }));
    } catch {
      return setFailed("sign_out");
    }
    try {
      // 로그아웃한 뒤에는 읽어 둔 기록, 단어, 화면을 이 기기에 남기지 않는다. 못 올린 기록은 남는다.
      await recorder?.forget();
      await forgetDevice();
    } catch {
      return setFailed("forget");
    }
    window.location.href = url;
  }

  /** 하는 동안에는 다시 누르지 못하게 한다. */
  async function during(run: () => Promise<void>) {
    setBusy(true);
    await run().finally(() => setBusy(false));
  }

  const start = () =>
    during(async () => {
      // 다른 탭에서 푼 것까지 센다.
      await recorder?.refresh();
      if (recorder && recorder.snapshot().pending > 0) box.current?.showModal();
      else await leave();
    });

  const uploadFirst = () =>
    during(async () => {
      await recorder?.sync();
      if (recorder?.snapshot().pending === 0) await leave();
    });

  const problem = failed && (
    <p role="alert">
      {failed === "sign_out"
        ? "로그아웃하지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요."
        : "이 기기에 저장한 단어를 지우지 못했어요. 로그아웃을 다시 눌러 주세요."}
    </p>
  );
  return (
    <>
      <button type="button" className="sign-out" disabled={busy} onClick={() => void start()}>
        로그아웃
      </button>
      {problem}
      <dialog ref={box} className="leave" aria-labelledby="sign-out-title">
        <h2 id="sign-out-title">
          {records.pending > 0 ? "아직 못 올린 기록이 있어요" : "기록을 모두 올렸어요"}
        </h2>
        <RecordStatus brief />
        <p>
          {records.unwritten > 0
            ? "이 기기에도 저장하지 못한 답이 있어, 지금 로그아웃하면 그 답은 사라져요."
            : "올리지 않고 로그아웃해도 기록은 이 기기에 남고, 같은 계정으로 다시 로그인하면 올라가요."}
        </p>
        {problem}
        <div className="actions">
          <button type="button" className="primary" autoFocus disabled={busy} onClick={() => void uploadFirst()}>
            {busy ? "올리는 중…" : "올리고 로그아웃하기"}
          </button>
          <button type="button" onClick={() => box.current?.close()}>
            그대로 있기
          </button>
          <button type="button" className="plain" disabled={busy} onClick={() => void during(leave)}>
            올리지 않고 로그아웃하기
          </button>
        </div>
      </dialog>
    </>
  );
}
