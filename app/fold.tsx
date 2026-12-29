"use client";

import { useState, type ReactNode, type ToggleEvent } from "react";
import { keep, readKept } from "./kept";

/** 여닫은 것은 이 기기에만 기억한다. */
const keyOf = (id: string) => `ttonawa.fold.${id}`;
const wasOpen = (id: string): boolean | null => {
  const kept = readKept(keyOf(id));
  return kept === null ? null : kept === "open";
};

/** 제목을 눌러 여닫는 묶음. 자료를 받은 뒤 브라우저에서만 그린다. */
export function Fold({
  id, title, note, startsOpen = true, level = 2, className = "", children,
}: {
  /** 기억할 이름. 화면마다 다르게 짓는다. */
  id: string;
  title: ReactNode;
  /** 닫혀 있을 때 제목 옆에 보이는 한마디 */
  note?: ReactNode;
  startsOpen?: boolean;
  /** 묶음 안의 묶음이면 3 */
  level?: 2 | 3;
  className?: string;
  children: ReactNode;
}) {
  const Heading = `h${level}` as const;
  const [open, setOpen] = useState(() => wasOpen(id) ?? startsOpen);
  const onToggle = (event: ToggleEvent<HTMLDetailsElement>) => {
    const next = event.currentTarget.open;
    // 처음 그릴 때도 온다. 누르지 않은 것은 기억하지 않는다.
    if (next === open) return;
    setOpen(next);
    keep(keyOf(id), next ? "open" : "closed");
  };
  return (
    <details className={`fold ${className}`.trim()} data-level={level} open={open} onToggle={onToggle}>
      <summary>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M8 5.5v13l10-6.5z" />
        </svg>
        <Heading>{title}</Heading>
        {note && <span>{note}</span>}
      </summary>
      <div>{children}</div>
    </details>
  );
}
