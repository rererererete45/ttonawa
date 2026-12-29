"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { ShallowLink } from "./shallow-link";

/** 좁은 화면에서는 목록이 가려지므로 돌아가는 링크를 보이고, 초점을 새 화면의 제목으로 옮긴다. */
export function PaneHeading({ children, lang }: { children: ReactNode; lang?: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // 넓은 화면에서는 목록에 있던 초점을 그대로 둔다. 누른 버튼이 사라졌을 때만 옮긴다.
    const wide = window.matchMedia("(min-width: 1024px)").matches;
    if (!wide || document.activeElement === document.body) heading.current?.focus();
  }, []);
  return (
    <>
      <ShallowLink className="back" href="/words">
        ← 목록
      </ShallowLink>
      <h2 ref={heading} tabIndex={-1} lang={lang}>
        {children}
      </h2>
    </>
  );
}
