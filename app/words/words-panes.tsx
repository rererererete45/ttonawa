"use client";

import { useSelectedLayoutSegment } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { WordList } from "./word-list";

/** 넓은 화면은 목록과 상세를 나란히, 좁은 화면은 하나씩 보여 준다 (명세서 10.2). */
export function WordsPanes({ children }: { children: ReactNode }) {
  const opened = useSelectedLayoutSegment() !== null;
  const list = useRef<HTMLElement>(null);
  const wasOpened = useRef(opened);

  // 상세를 닫아 초점이 사라졌으면 목록의 보던 줄로 돌려준다.
  useEffect(() => {
    if (wasOpened.current && !opened && document.activeElement === document.body) {
      list.current
        ?.querySelector<HTMLElement>('[data-index][tabindex="0"]')
        ?.focus({ preventScroll: true });
    }
    wasOpened.current = opened;
  }, [opened]);

  return (
    <main className="words" data-opened={opened}>
      <section ref={list} className="list-pane" aria-label="단어 목록">
        <WordList />
      </section>
      <section className="detail-pane" aria-label="단어 상세">
        {children}
      </section>
    </main>
  );
}
