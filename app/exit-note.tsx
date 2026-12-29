"use client";

import { useSyncExternalStore } from "react";
import { exitGate } from "@/lib/back-gate";

const nothing = () => () => undefined;
const no = () => false;

/**
 * 휴대폰에서 다음 뒤로 가기에 앱이 꺼진다는 안내 (명세서 10.1). 언제 보일지는 lib/exit-gate.ts가 정한다.
 * 시간이 지나도 지우지 않는다. 안내 없이 꺼지면 안 된다.
 */
export function ExitNote() {
  const gate = exitGate();
  const warned = useSyncExternalStore(gate?.subscribe ?? nothing, gate?.snapshot ?? no, no);
  return (
    <div className="exit-note" role="status">
      {warned && <p>한 번 더 누르면 나가요</p>}
    </div>
  );
}
