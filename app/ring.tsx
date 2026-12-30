import type { CSSProperties, ReactNode } from "react";

/** 동그란 진행 표시. 값은 안에 글로도 적으므로 그림은 읽어 주지 않는다. */
export function Ring({ value, children }: { value: number; children: ReactNode }) {
  return (
    <div className="ring" style={{ "--value": value } as CSSProperties}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r="53" />
        {value > 0 && <circle className="ring-value" cx="60" cy="60" r="53" pathLength={1} />}
      </svg>
      <div>{children}</div>
    </div>
  );
}
