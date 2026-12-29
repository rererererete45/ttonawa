/// <reference lib="esnext" />
/// <reference lib="webworker" />
// 서비스 워커. 빌드한 앱에서만 켠다 (명세서 13.2).
// 로그인하지 않아도 열리는 파일이므로 단어, 이메일, 기록을 넣지 않는다.
// 새 버전은 화면과 파일을 다 저장하면 창이 닫히기를 기다리지 않고 바꾼다. 휴대폰에서는 앱을 닫아도
// 다른 창이 남아 예전 버전에 머물 수 있다. 시험을 푸는 창이 있으면 바꾸지 않는다.
import {
  NetworkFirst, NetworkOnly, Serwist, type PrecacheEntry, type SerwistGlobalConfig, type SerwistPlugin,
} from "serwist";
import {
  deletePages, knowsEveryQuiz, OFFLINE_PAGES, offlinePageOf, PAGES_CACHE, PREPARE, QUIZ_LOCK, SWITCH,
  withPagesLock, type PrepareReply, type SwitchReply,
} from "@/lib/offline/pages";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
    __APP_VERSION: string;
  }
}
declare const self: ServiceWorkerGlobalScope;

const PAGES = PAGES_CACHE + self.__APP_VERSION;
/** 인터넷에 연결됐다고 나와도 서버에 닿지 않을 때가 있다. 이만큼 기다리고 저장한 화면을 연다. */
const WAIT_SECONDS = 3;
const SAVE_TIMEOUT_MS = 15_000;
/**
 * 설치가 끝나면 열린 화면이 예전 서비스 워커에도 준비됐는지 묻는다. 그 일과 겹쳐 바꾸면 Chrome은
 * 예전 서비스 워커가 30초쯤 쉴 때까지 바꾸지 않는다. 물음이 끝나도록 이만큼 기다린다.
 */
const SWITCH_DELAY_MS = 3_000;

/** 저장한 화면이 없는 기기. 로그인한 적이 없거나 로그아웃했다. */
const NOTHING_SAVED = `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>또나와</title><style>
:root{color-scheme:light dark}
body{display:grid;min-height:100dvh;margin:0;place-content:center;justify-items:center;gap:.75rem;padding:1rem;box-sizing:border-box;
background:#f3f7ff;color:#0f172a;font-family:Pretendard,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;line-height:1.5;text-align:center;word-break:keep-all}
h1,p{margin:0}h1{font-size:1.5rem}p{color:#475569}
a{display:grid;place-items:center;min-width:12rem;min-height:3.5rem;margin-top:.75rem;border-radius:1rem;background:#2563eb;color:#fff;font-weight:600;text-decoration:none}
@media (prefers-color-scheme:dark){body{background:#0c1424;color:#e9effa}p{color:#a9b8d0}a{background:#84b2ff;color:#0c1424}}
</style></head><body><h1>인터넷에 연결되지 않았어요</h1>
<p>이 기기에 저장한 화면이 없어요. 인터넷에 연결하고 로그인해 주세요.</p><a href="">다시 열기</a></body></html>`;

const pages: SerwistPlugin = {
  // 화면은 savePages에서만 저장한다. 로그인 화면으로 넘어간 응답이 섞이지 않게 한다.
  cacheWillUpdate: async () => null,
  cacheKeyWillBeUsed: async ({ request }) => offlinePageOf(new URL(request.url)) ?? request,
  handlerDidError: async () =>
    new Response(NOTHING_SAVED, {
      status: 503,
      headers: { "content-type": "text/html; charset=utf-8" },
    }),
};

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  precacheOptions: { ignoreURLParametersMatching: [/^dpl$/] },
  // 여기에 없는 요청은 건드리지 않는다. `/api/`는 저장하지도 대신 답하지도 않는다.
  runtimeCaching: [
    {
      matcher: ({ request, sameOrigin, url: { pathname } }) =>
        sameOrigin && request.mode === "navigate" && !pathname.startsWith("/api/"),
      handler: new NetworkFirst({
        cacheName: PAGES,
        networkTimeoutSeconds: WAIT_SECONDS,
        plugins: [pages],
      }),
    },
    {
      // 앱 안에서 화면을 옮길 때 Next가 보내는 요청. 실패하면 Next가 주소를 새로 열어 위로 온다.
      matcher: ({ request, sameOrigin }) => sameOrigin && request.headers.get("RSC") === "1",
      handler: new NetworkOnly({ networkTimeoutSeconds: WAIT_SECONDS }),
    },
  ],
});

/** 로그인한 화면이면서 이 버전의 파일만 쓰는 화면인가. 아니면 null */
async function fetchPage(page: string): Promise<Response | null> {
  const response = await fetch(page, {
    cache: "no-store",
    credentials: "same-origin",
    // 로그인이 풀려 있으면 로그인 화면으로 넘어간다. 따라가지 않는다.
    redirect: "manual",
    signal: AbortSignal.timeout(SAVE_TIMEOUT_MS),
  });
  if (response.status !== 200 || !response.headers.get("content-type")?.startsWith("text/html")) {
    return null;
  }
  const html = await response.text();
  // 그사이 다른 버전이 배포됐으면 이 버전이 갖고 있지 않은 파일이 적혀 있다.
  const files = html.match(/\/_next\/static\/[^"'\\?\s)<>]+/g) ?? [];
  const known = files.every((file) => serwist.getPrecacheKeyForUrl(file) !== undefined);
  // 쿠키 같은 응답 머리글은 두고 내용만 담는다.
  return files.length > 0 && known
    ? new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } })
    : null;
}

/** 빠진 화면을 모두 저장한다. 하나라도 받지 못하면 아무것도 저장하지 않는다. */
const savePages = (): Promise<boolean> =>
  withPagesLock(async () => {
    const missing: string[] = [];
    for (const page of OFFLINE_PAGES) {
      if (!(await caches.match(page, { cacheName: PAGES }))) missing.push(page);
    }
    const fetched = await Promise.all(missing.map(fetchPage)).catch(() => [null]);
    if (fetched.includes(null)) return false;
    const cache = await caches.open(PAGES);
    await Promise.all(missing.map((page, index) => cache.put(page, fetched[index]!)));
    return true;
  });

/** 미리 저장한 파일이 모두 있는지 보고, 브라우저가 지운 것이 있으면 다시 받는다. */
async function checkFiles(): Promise<boolean> {
  const cache = await caches.open(serwist.precacheStrategy.cacheName);
  const saved = new Set((await cache.keys()).map(({ url }) => url));
  const missing = serwist.getPrecachedUrls()
    .map((url) => serwist.getPrecacheKeyForUrl(url)!)
    .filter((key) => !saved.has(key));
  return cache.addAll(missing).then(() => true, () => false);
}

/** 푸는 시험이 없으면 기다리지 않고 이 버전으로 바꾼다. 열린 화면은 새로 고치지 않는다. */
const switchIfIdle = (): Promise<boolean> =>
  navigator.locks.request(QUIZ_LOCK, { ifAvailable: true }, async (lock) => {
    if (!lock) return false;
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const { held = [] } = await navigator.locks.query();
    if (!knowsEveryQuiz(windows.map(({ url }) => url), held.map(({ name }) => name))) return false;
    void self.skipWaiting();
    return true;
  }) as Promise<boolean>;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const used = (await caches.keys()).some((name) => name.startsWith(PAGES_CACHE));
      // 쓰던 기기에서 새 버전의 화면을 받지 못했으면 설치하지 않는다.
      // 그대로 바꾸면 되던 오프라인이 안 되게 된다. 예전 버전을 쓰다가 다음에 다시 해 본다.
      const saved = await savePages();
      if (!saved && used) throw new Error("새 버전의 화면을 저장하지 못했다");
      // 예전 화면은 SWITCH를 보낼 줄 모르므로 스스로도 바꾼다. 파일까지 다 저장해야 installed가 된다.
      const { serviceWorker } = self;
      if (saved) {
        serviceWorker.addEventListener("statechange", () => {
          if (serviceWorker.state === "installed") setTimeout(() => void switchIfIdle(), SWITCH_DELAY_MS);
        });
      }
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(withPagesLock(() => deletePages(PAGES)));
});

self.addEventListener("message", (event) => {
  const [port] = event.ports;
  if (event.data === SWITCH) {
    const answer = (switched: boolean) => port.postMessage({ switched } satisfies SwitchReply);
    event.waitUntil(switchIfIdle().then(answer, () => answer(false)));
  }
  if (event.data !== PREPARE) return;
  const answer = (ready: boolean) =>
    port.postMessage({ ready, pages: OFFLINE_PAGES, version: self.__APP_VERSION } satisfies PrepareReply);
  event.waitUntil(
    (async () => answer((await savePages()) && (await checkFiles())))().catch(() => answer(false)),
  );
});

serwist.addEventListeners();
