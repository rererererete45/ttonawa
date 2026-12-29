// 뒤로 가기를 Next보다 먼저 받는 자리.
// 브라우저는 popstate를 등록한 순서대로 알린다. 화면이 열린 뒤에 등록하면
// Next가 이미 화면을 바꾼 다음이라 막을 수 없다.
// 풀던 문제나 적던 단어를 지키는 확인(app/leave-guard.tsx)이 먼저이고, 그것이 받지 않은 것만
// 앱을 나갈지 묻는 데(lib/exit-gate.ts) 쓴다. 그래서 창이 두 개 뜨지 않는다.
import { deviceOf } from "@/lib/logs/entry";
import { ExitGate, type NavigationLike } from "./exit-gate";

/** 받아서 처리했으면 참. 그러면 Next와 나가기 확인은 모른다. */
type Guard = (event: PopStateEvent) => boolean;

let guard: Guard | null = null;
let exit: ExitGate | null = null;

/** instrumentation-client.ts에서 Next가 시작되기 전에 한 번 부른다. */
export function openBackGate(): void {
  exit = createExitGate();
  window.addEventListener("popstate", (event) => {
    if (guard?.(event)) exit?.follow();
    else if (exit?.back()) event.stopImmediatePropagation();
  }, true);
  if (!exit) return;
  const touched = () => exit?.touch(guard !== null);
  // 밀어서 뒤로 가는 손짓은 touchcancel로 끝나 여기에 오지 않는다.
  window.addEventListener("touchend", touched, { capture: true, passive: true });
  window.addEventListener("click", touched, true);
}

export function setBackGuard(next: Guard | null): void {
  guard = next;
}

/** 휴대폰이 아니면 null */
export const exitGate = (): ExitGate | null => exit;

function createExitGate(): ExitGate | null {
  const { navigation } = window as { navigation?: NavigationLike };
  if (!navigation || deviceOf(navigator.userAgent) !== "android") return null;
  return new ExitGate({
    navigation,
    history: window.history,
    url: () => window.location.href,
    storage: {
      getItem: (key) => window.sessionStorage.getItem(key),
      setItem: (key, value) => window.sessionStorage.setItem(key, value),
    },
    activated: () => navigator.userActivation.isActive,
    busy: () => window.location.pathname === "/signin" || document.querySelector("dialog[open]") !== null,
    close: () => window.close(),
    later: (run, ms) => void setTimeout(run, ms),
  });
}
