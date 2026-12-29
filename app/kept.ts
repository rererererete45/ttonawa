// 이 기기에만 두는 작은 선택(여닫은 묶음, 켜 둔 스위치). 저장소를 막아 둔 브라우저에서도 앱은 쓸 수 있어야 한다.

export function readKept(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function keep(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // 다음에 기본값으로 시작할 뿐이다.
  }
}
