// 인터넷 없이 여는 화면의 목록. 화면과 서비스 워커가 함께 쓴다.

/** 앱을 한 번 열면 모두 기기에 저장한다. 서버가 주소마다 다르게 그리는 것만 따로 적는다. */
export const OFFLINE_PAGES = [
  "/",
  "/quiz",
  "/quiz?scope=today",
  "/quiz?scope=wrong",
  "/quiz/practice",
  "/listen",
  // 어느 편이든 서버가 같은 화면을 준다. 글과 음원은 기기에서 채운다.
  "/listen/article",
  "/stats",
  "/settings",
  "/words",
  "/words/new",
  // 단어 상세는 어느 단어든 서버가 같은 화면을 준다. 단어는 기기에서 채운다.
  "/words/word",
  "/ja",
  "/ja/quiz",
  "/ja/quiz?scope=today",
  "/ja/quiz?scope=wrong",
  "/ja/stats",
  "/ja/settings",
  "/ja/words",
  // 한자 상세도 어느 한자든 같은 화면이다.
  "/ja/words/kanji",
] as const;
export type OfflinePage = (typeof OFFLINE_PAGES)[number];

/** 이 주소를 열 때 쓸 저장된 화면. 없으면 null */
export function offlinePageOf({ pathname, searchParams }: URL): OfflinePage | null {
  if (pathname === "/quiz" || pathname === "/ja/quiz") {
    const scope = searchParams.get("scope");
    return scope === "today" || scope === "wrong" ? `${pathname}?scope=${scope}` : pathname;
  }
  switch (pathname) {
    case "/": case "/quiz/practice": case "/listen": case "/stats": case "/settings": case "/words": case "/words/new":
    case "/ja": case "/ja/stats": case "/ja/settings": case "/ja/words": return pathname;
  }
  if (/^\/listen\/[^/]+$/.test(pathname)) return "/listen/article";
  if (/^\/ja\/words\/[^/]+$/.test(pathname)) return "/ja/words/kanji";
  return /^\/words\/[^/]+$/.test(pathname) ? "/words/word" : null;
}

/** 화면은 그 화면이 쓰는 파일과 짝이 맞아야 하므로 앱의 버전마다 따로 담는다. */
export const PAGES_CACHE = "ttonawa-pages-";
/** 화면을 저장하는 일과 로그아웃하며 지우는 일이 겹치지 않게 한다. */
const PAGES_LOCK = "ttonawa.pages";

export const withPagesLock = <T>(run: () => Promise<T>): Promise<T> =>
  navigator.locks.request(PAGES_LOCK, run) as Promise<T>;

/** 저장한 화면을 지운다. keep은 남길 버전의 이름 */
export async function deletePages(keep?: string): Promise<void> {
  const names = await caches.keys();
  await Promise.all(
    names.filter((name) => name.startsWith(PAGES_CACHE) && name !== keep).map((name) => caches.delete(name)),
  );
}

/** 화면이 서비스 워커에 보내는 부탁. 받은 port로 PrepareReply를 돌려준다. */
export const PREPARE = "PREPARE_OFFLINE";
export interface PrepareReply {
  /** 화면과 파일이 모두 저장돼 있다. */
  ready: boolean;
  /** 그 서비스 워커가 저장하는 화면. 아직 열려 있는 예전 화면이 이 칸을 본다. */
  pages?: readonly string[];
  /** 그 서비스 워커의 버전. SWITCH를 모르는 예전 버전은 보내지 않는다. */
  version?: string;
}

/** 다 받아 두고 기다리는 새 버전에 지금 바꿔 달라는 부탁. 받은 port로 SwitchReply를 돌려준다. */
export const SWITCH = "SWITCH_VERSION";
export interface SwitchReply {
  /** 거짓이면 시험을 푸는 중이라 바꾸지 않았다. */
  switched: boolean;
}

/** 시험을 푸는 동안 쥔다. 하나라도 있으면 새 버전으로 바꾸지 않는다. */
export const QUIZ_LOCK = "ttonawa.quiz";
/** 시험 화면이 열려 있는 동안 쥔다. 이것을 쥐지 않은 시험 화면은 푸는 중인지 알 수 없는 예전 버전이다. */
export const QUIZ_SCREEN_LOCK = "ttonawa.quiz.screen";

/** 열린 시험 화면이 모두 QUIZ_LOCK을 쓸 줄 아는가. held는 지금 쥐고 있는 잠금의 이름 */
export function knowsEveryQuiz(windows: readonly string[], held: readonly (string | undefined)[]): boolean {
  const quizzes = windows.filter((url) => ["/quiz", "/ja/quiz"].includes(new URL(url).pathname)).length;
  return quizzes <= held.filter((name) => name === QUIZ_SCREEN_LOCK).length;
}

/** 돌려준 함수를 부를 때까지 잠금을 쥔다. 창이 닫히면 저절로 풀린다. */
export function holdLock(name: string): () => void {
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  void navigator.locks?.request(name, { mode: "shared" }, () => released).catch(() => undefined);
  return release;
}
