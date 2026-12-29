// 인터넷 없이 여는 화면의 목록. 화면과 서비스 워커가 함께 쓴다.

/** 앱을 한 번 열면 모두 기기에 저장한다. 서버가 주소마다 다르게 그리는 것만 따로 적는다. */
export const OFFLINE_PAGES = [
  "/",
  "/quiz",
  "/quiz?scope=today",
  "/quiz?scope=wrong",
  "/stats",
  "/settings",
  "/words",
  "/words/new",
  // 단어 상세는 어느 단어든 서버가 같은 화면을 준다. 단어는 기기에서 채운다.
  "/words/word",
] as const;
export type OfflinePage = (typeof OFFLINE_PAGES)[number];

/** 이 주소를 열 때 쓸 저장된 화면. 없으면 null */
export function offlinePageOf({ pathname, searchParams }: URL): OfflinePage | null {
  if (pathname === "/quiz") {
    const page = `/quiz?scope=${searchParams.get("scope")}`;
    return page === "/quiz?scope=today" || page === "/quiz?scope=wrong" ? page : "/quiz";
  }
  switch (pathname) {
    case "/": case "/stats": case "/settings": case "/words": case "/words/new": return pathname;
  }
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
  /** 그 서비스 워커가 저장하는 화면. 이 칸이 생기기 전의 버전은 보내지 않는다. */
  pages?: readonly string[];
}

/** 이 버전의 화면을 모두 저장하는 서비스 워커가 보낸 답인가 */
export const hasEveryPage = ({ pages = [] }: PrepareReply): boolean =>
  OFFLINE_PAGES.every((page) => pages.includes(page));
