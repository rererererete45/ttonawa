// 뒤로 가기를 Next보다 먼저 받는 자리.
// 브라우저는 popstate를 등록한 순서대로 알린다. 화면이 열린 뒤에 등록하면
// Next가 이미 화면을 바꾼 다음이라 막을 수 없다.
type Guard = (event: PopStateEvent) => void;

let guard: Guard | null = null;

/** instrumentation-client.ts에서 Next가 시작되기 전에 한 번 부른다. */
export function openBackGate(): void {
  window.addEventListener("popstate", (event) => guard?.(event), true);
}

export function setBackGuard(next: Guard | null): void {
  guard = next;
}
