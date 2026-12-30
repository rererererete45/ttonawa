// 뒤로 가기를 Next보다 먼저 받는 자리.
// 브라우저는 popstate를 등록한 순서대로 알린다. 화면이 열린 뒤에 등록하면
// Next가 이미 화면을 바꾼 다음이라 막을 수 없다.
// 풀던 문제나 적던 단어를 지키는 확인(app/leave-guard.tsx)이 먼저이고, 그것이 받지 않은 것만
// 앱을 나가는 데(lib/exit-gate.ts) 쓴다.
import { deviceOf } from "@/lib/logs/entry";
import { ExitGate, type NavigationLike } from "./exit-gate";
import { isReplayed, travelBack } from "./motion";

/** 받아서 처리했으면 참. 그러면 Next와 lib/exit-gate.ts는 모른다. */
type Guard = (event: PopStateEvent) => boolean;

let guard: Guard | null = null;
let exit: ExitGate | null = null;

/**
 * instrumentation-client.ts에서 Next가 시작되기 전에 한 번 부른다.
 * isMenu는 이 경로가 휴대폰의 아래쪽 탭으로 여는 화면인가
 */
export function openBackGate(isMenu: (pathname: string) => boolean): void {
  exit = createExitGate(isMenu);
  window.addEventListener("popstate", (event) => {
    if (isReplayed(event)) return;
    if (guard?.(event)) exit?.follow();
    else if (exit?.back() || travelBack(event)) event.stopImmediatePropagation();
  }, true);
  if (!exit) return;
  // 밀어서 뒤로 가는 손짓은 touchcancel로 끝나 여기에 오지 않는다.
  window.addEventListener("touchend", () => exit?.touch(), { capture: true, passive: true });
  // 화면을 밀어도 touchend는 오지만 Chrome은 누른 것으로 치지 않는다. 자리는 정말 눌렸을 때만 더한다.
  window.addEventListener("click", (event) => {
    if (event.isTrusted) exit?.press();
  }, true);
  // 화면은 그대로 두고 자리만 옮길 때, 브라우저가 그 자리에서 보던 스크롤로 되돌리지 않게 한다.
  window.navigation.addEventListener("navigate", (event) => {
    if (event.navigationType !== "traverse" || !event.canIntercept) return;
    if (exit?.stays(event.destination.index)) event.intercept({ scroll: "manual", focusReset: "manual" });
  });
  // 떠났던 문서를 그대로 되살리면 스크립트가 다시 시작되지 않는다.
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) exit?.arrive(true);
  });
}

export function setBackGuard(next: Guard | null): void {
  guard = next;
}
/** 풀던 문제나 적던 내용이 있어 화면을 지켜야 하는가 */
export const isGuarded = (): boolean => guard !== null;

/** 휴대폰이 아니면 null */
export const exitGate = (): ExitGate | null => exit;

function createExitGate(isMenu: (pathname: string) => boolean): ExitGate | null {
  const { navigation } = window as { navigation?: NavigationLike };
  if (!navigation || deviceOf(navigator.userAgent) !== "android") return null;
  const [opened] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
  return new ExitGate({
    navigation,
    history: window.history,
    url: () => window.location.href,
    isMenu: (url) => isMenu(new URL(url).pathname),
    storage: {
      getItem: (key) => window.sessionStorage.getItem(key),
      setItem: (key, value) => window.sessionStorage.setItem(key, value),
    },
    activated: () => navigator.userActivation.isActive,
    busy: () => window.location.pathname === "/signin" || document.querySelector("dialog[open]") !== null,
    open: (url) => window.location.replace(url),
    later: (run, ms) => void setTimeout(run, ms),
  }, opened?.type === "back_forward" || opened?.type === "reload");
}
