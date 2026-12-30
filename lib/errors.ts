// 화면에서 난 오류를 이 기기에만 몇 개 적어 둔다. 설정의 `진단 정보 복사`에서만 꺼내 쓰고, 밖으로 보내지 않는다.

export interface Trouble {
  at: string;
  /** 오류의 이름과 첫 줄 */
  what: string;
  /** 어느 화면에서 났는가. 주소의 검색어는 뺀다. */
  where: string;
}

const KEY = "ttonawa.errors";
const MOST = 20;
const LONGEST = 300;

export function troubles(): Trouble[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(saved) ? (saved as Trouble[]) : [];
  } catch {
    return [];
  }
}

/** 사용자가 그만두거나 인터넷이 끊겨 생기는 것은 오류가 아니다. */
const isOrdinary = (text: string) => /AbortError|TimeoutError|Failed to fetch|NetworkError|Load failed/.test(text);

export function note(error: unknown): void {
  const [first = ""] = String(error instanceof Error ? `${error.name}: ${error.message}` : error).split("\n");
  if (first === "" || isOrdinary(first)) return;
  try {
    const entry: Trouble = { at: new Date().toISOString(), what: first.slice(0, LONGEST), where: location.pathname };
    localStorage.setItem(KEY, JSON.stringify([entry, ...troubles()].slice(0, MOST)));
  } catch {
    // 적지 못해도 앱은 그대로 쓴다.
  }
}

/** 아무도 받지 않은 오류를 적는다. 돌려준 함수를 부르면 그만둔다. */
export function watchErrors(): () => void {
  const failed = ({ error, message }: ErrorEvent) => note(error ?? message);
  const rejected = ({ reason }: PromiseRejectionEvent) => note(reason);
  window.addEventListener("error", failed);
  window.addEventListener("unhandledrejection", rejected);
  return () => {
    window.removeEventListener("error", failed);
    window.removeEventListener("unhandledrejection", rejected);
  };
}
