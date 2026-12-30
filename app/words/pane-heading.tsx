"use client";

import { useEffect, useRef, type ComponentProps, type ReactNode } from "react";
import { ShallowLink } from "./shallow-link";

/** 좁은 화면에서는 목록이 가려지므로 돌아가는 링크를 보인다. */
export function BackToList({ href = "/words" }: { href?: string }) {
  return (
    <ShallowLink className="back" href={href}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M14 6l-6 6 6 6" />
      </svg>
      목록
    </ShallowLink>
  );
}

export function PaneHeading({ children }: { children: ReactNode }) {
  return (
    <>
      <BackToList />
      <PaneTitle>{children}</PaneTitle>
    </>
  );
}

/** 새로 연 화면의 제목. 초점을 여기로 옮긴다. */
export function PaneTitle({ children, ...rest }: ComponentProps<"h2">) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // 넓은 화면에서는 목록에 있던 초점을 그대로 둔다. 누른 버튼이 사라졌을 때만 옮긴다.
    const wide = window.matchMedia("(min-width: 1024px)").matches;
    if (!wide || document.activeElement === document.body) heading.current?.focus();
  }, []);
  return (
    <h2 {...rest} ref={heading} tabIndex={-1}>
      {children}
    </h2>
  );
}
