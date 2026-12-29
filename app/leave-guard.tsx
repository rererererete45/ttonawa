"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, type ReactNode } from "react";
import { exitGate, setBackGuard } from "@/lib/back-gate";

type EntryChange = Event & { navigationType: string | null };
type Entries = EventTarget & { currentEntry: { index: number } | null };
const navigationOf = (): Entries | undefined => (window as { navigation?: Entries }).navigation;

/** 방문 기록에서 지금 있는 자리. 알려 주지 않는 브라우저에서는 null */
const historyIndex = (): number | null => navigationOf()?.currentEntry?.index ?? null;

const UNSAVED = {
  title: "저장하지 않은 내용이 있어요",
  text: "지금 나가면 적던 내용이 사라져요.",
  stay: "계속 적기",
  go: "저장하지 않고 나가기",
};

/**
 * 저장하지 않은 내용이 있을 때 나가려 하면 확인을 받는다.
 * - 링크: 눌린 것을 멈추고 묻는다. 새 탭으로 여는 링크는 그대로 둔다.
 * - 뒤로 가기, 앞으로 가기: 이미 옮겨진 주소를 제자리로 돌려놓고 묻는다.
 * - 창 닫기, 새로 고침, 다른 사이트: 브라우저의 확인 창이 뜬다. 문구는 정할 수 없다.
 */
export function useLeaveGuard(
  dirty: boolean,
  copy: typeof UNSAVED = UNSAVED,
  /** 지금 화면을 가리키는 링크를 눌렀을 때 확인을 받고 할 일. 없으면 그대로 머문다. */
  onSamePage?: () => void,
  /** 휴대폰의 메뉴 화면이거나 앱에 돌아갈 화면이 없어 뒤로 가도 머무를 때, 나가기를 고르면 할 일 */
  onNowhere: (() => void) | undefined = onSamePage,
): {
  dialog: ReactNode;
  /** 화면 안의 버튼으로 나갈 때 쓴다. 바뀐 것이 없으면 바로 실행한다. */
  leave: (action: () => void) => void;
} {
  const router = useRouter();
  const pathname = usePathname();
  const box = useRef<HTMLDialogElement>(null);
  /** 나가기를 고르면 할 일 */
  const pending = useRef<(() => void) | null>(null);
  /** 나가기로 정했으면 다시 묻지 않는다. */
  const leaving = useRef(false);

  const samePage = useRef(onSamePage);
  const nowhere = useRef(onNowhere);
  useEffect(() => {
    samePage.current = onSamePage;
    nowhere.current = onNowhere;
  });

  const ask = useCallback((action: () => void) => {
    pending.current = action;
    if (!box.current?.open) box.current?.showModal();
  }, []);

  useEffect(() => {
    if (!dirty) return;
    leaving.current = false;
    let home = historyIndex();
    let returning = false;
    // 휴대폰에서는 푸는 동안에도 lib/exit-gate.ts가 같은 화면의 자리를 더한다. 있던 자리가 그만큼 위로 간다.
    const onEntry = (event: Event) => {
      if ((event as EntryChange).navigationType === "push") home = historyIndex();
    };

    function onClick(event: MouseEvent) {
      if (leaving.current || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.("a");
      if (!link?.href || (link.target && link.target !== "_self")) return;
      const url = new URL(link.href);
      if (url.origin !== window.location.origin) return;
      // Next의 링크가 받기 전에 멈춘다.
      event.preventDefault();
      event.stopPropagation();
      if (url.pathname === pathname) {
        if (samePage.current) ask(samePage.current);
        return;
      }
      ask(() => router.push(url.pathname + url.search));
    }

    function onPopState(event: PopStateEvent): boolean {
      if (leaving.current) return false;
      // Next가 화면을 바꾸기 전에 멈춘다. 주소만 바뀌었고 적던 화면은 그대로다.
      event.stopImmediatePropagation();
      const index = historyIndex();
      if (index === null || home === null ? returning : index === home) {
        returning = false;
        return true;
      }
      const moved = index === null || home === null ? -1 : index - home;
      returning = true;
      window.history.go(-moved);
      // 휴대폰의 메뉴 화면이나 앱의 첫 화면에서는 뒤로 가도 화면이 그대로다. 하던 것만 끝낸다.
      const stays = moved < 0 && index !== null && exitGate()?.holds(index);
      ask(() => (stays && nowhere.current ? nowhere.current() : window.history.go(moved)));
      return true;
    }

    const onUnload = (event: BeforeUnloadEvent) => {
      if (!leaving.current) event.preventDefault();
    };

    document.addEventListener("click", onClick, true);
    setBackGuard(onPopState);
    const navigation = exitGate() ? navigationOf() : undefined;
    navigation?.addEventListener("currententrychange", onEntry);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      document.removeEventListener("click", onClick, true);
      setBackGuard(null);
      navigation?.removeEventListener("currententrychange", onEntry);
      window.removeEventListener("beforeunload", onUnload);
    };
  }, [dirty, pathname, router, ask]);

  const leave = (action: () => void) => (dirty ? ask(action) : action());

  // Esc와 휴대폰의 뒤로 가기는 브라우저가 창을 닫아 주므로 머물기가 된다.
  const dialog = (
    <dialog ref={box} className="leave" aria-labelledby="leave-title" aria-describedby="leave-text">
      <h2 id="leave-title">{copy.title}</h2>
      <p id="leave-text">{copy.text}</p>
      <div className="actions">
        <button type="button" className="primary" autoFocus onClick={() => box.current?.close()}>
          {copy.stay}
        </button>
        <button
          type="button"
          onClick={() => {
            leaving.current = true;
            box.current?.close();
            pending.current?.();
          }}
        >
          {copy.go}
        </button>
      </div>
    </dialog>
  );
  return { dialog, leave };
}
