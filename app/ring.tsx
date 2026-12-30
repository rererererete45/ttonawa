"use client";

import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";

/** 이름마다 마지막으로 보인 값 */
const shown = new Map<string, number>();

/**
 * 동그란 진행 표시. 값은 안에 글로도 적으므로 그림은 읽어 주지 않는다.
 * 이름을 주면, 시험을 보고 돌아왔을 때 아까 보던 데서부터 차오른다.
 */
export function Ring({ value, name, children }: { value: number; name?: string; children: ReactNode }) {
  const ring = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!name) return;
    const from = shown.get(name);
    shown.set(name, value);
    const element = ring.current;
    if (!element || from === undefined || from >= value) return;
    element.style.setProperty("--from", String(from));
    element.dataset.filling = "";
    return () => void delete element.dataset.filling;
  }, [name, value]);
  return (
    <div ref={ring} className="ring" style={{ "--value": value } as CSSProperties}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r="53" />
        {value > 0 && <circle className="ring-value" cx="60" cy="60" r="53" pathLength={1} />}
      </svg>
      <div>{children}</div>
    </div>
  );
}
