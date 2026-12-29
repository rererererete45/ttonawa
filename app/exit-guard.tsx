"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { exitGate } from "@/lib/back-gate";
import type { ExitStep } from "@/lib/exit-gate";

/** 안내를 보여 주는 시간. 사라진 뒤에도 화면을 만지기 전에는 두 번째로 센다. */
const SHOWN_MS = 3_000;

const nothing = () => () => undefined;
const idle = (): ExitStep => "idle";

/** 휴대폰의 메뉴 화면이나 앱의 첫 화면에서 뒤로 가면 나갈지 묻는다 (명세서 10.1). 세는 일은 lib/exit-gate.ts가 한다. */
export function ExitGuard() {
  const gate = exitGate();
  const step = useSyncExternalStore(gate?.subscribe ?? nothing, gate?.snapshot ?? idle, idle);
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (step === "asking") box.current?.showModal();
    else box.current?.close();
  }, [step]);

  return (
    <>
      <div className="exit-note" role="status">
        {step === "warned" && <Brief text="한 번 더 누르면 나갈지 물어봐요" />}
        {step === "released" && <p>뒤로 가기를 한 번 더 누르면 나가요</p>}
      </div>
      {/* 창이 떠 있을 때의 뒤로 가기는 브라우저가 창을 닫아 주므로 계속 쓰기가 된다. */}
      <dialog ref={box} className="leave" aria-labelledby="exit-title" onClose={() => gate?.stay()}>
        <h2 id="exit-title">앱을 나갈까요?</h2>
        <div className="actions">
          <button type="button" className="primary" autoFocus onClick={() => gate?.stay()}>
            계속 쓰기
          </button>
          <button type="button" onClick={() => gate?.leave()}>
            나가기
          </button>
        </div>
      </dialog>
    </>
  );
}

function Brief({ text }: { text: string }) {
  const [shown, setShown] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setShown(false), SHOWN_MS);
    return () => clearTimeout(timer);
  }, []);
  return shown && <p>{text}</p>;
}
