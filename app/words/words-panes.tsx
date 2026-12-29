"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { WordScreen } from "./[id]/word-screen";
import { NewWordScreen } from "./new/new-word-screen";
import { WordList } from "./word-list";

/** 주소에서 열린 단어의 번호나 `new`. 목록이면 null */
function openedIn(pathname: string): string | null {
  const [, segment] = /^\/words\/([^/]+)$/.exec(pathname) ?? [];
  try {
    return segment ? decodeURIComponent(segment) : null;
  } catch {
    return segment;
  }
}

/**
 * 넓은 화면은 목록과 상세를 나란히, 좁은 화면은 하나씩 보여 준다 (명세서 10.2).
 * 상세는 서버가 준 화면이 아니라 주소를 보고 그린다. 그래야 인터넷이 없어도 열린다.
 */
export function WordsPanes({ children }: { children: ReactNode }) {
  const id = openedIn(usePathname());
  const opened = id !== null;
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

  const title = id === null ? "단어장" : id === "new" ? "단어 추가" : "단어";
  useEffect(() => {
    document.title = `${title} | 또나와`;
  }, [title]);

  return (
    <main className="words" data-opened={opened}>
      <section ref={list} className="list-pane" aria-label="단어 목록">
        <WordList opened={id} />
      </section>
      <section className="detail-pane" aria-label="단어 상세">
        {id === null ? (
          // 넓은 화면의 오른쪽에만 보인다.
          <p className="status">목록에서 단어를 고르면 여기에 보여요.</p>
        ) : id === "new" ? (
          <NewWordScreen />
        ) : (
          <WordScreen key={id} id={id} />
        )}
        {children}
      </section>
    </main>
  );
}
