// 일본어 자료에 브라우저의 기능을 이어 준다. 화면을 옮겨 다녀도 하나만 쓴다.
import { keepJapanese, loadKeptJapanese } from "@/lib/offline/browser";
import { readJson, UNREADABLE } from "@/lib/packed";
import type { JapaneseResponse } from "./rules";
import { JapaneseStore, type JapaneseResult } from "./store";

const TIMEOUT_MS = 45_000;
/** 거의 바뀌지 않는다. 앱으로 돌아왔을 때 이만큼 지났으면 다시 확인한다. */
const RECHECK_MS = 10 * 60_000;

async function fetchJapanese(etag: string | null): Promise<JapaneseResult> {
  try {
    const response = await fetch("/api/japanese", {
      cache: "no-store",
      ...(etag && { headers: { "if-none-match": etag } }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === 401) return { kind: "signed_out" };
    if (response.status === 304) return { kind: "same" };
    if (response.ok) {
      const body = await readJson<JapaneseResponse>(response);
      return Array.isArray(body?.words) && Array.isArray(body.kanji)
        ? { kind: "ok", etag: response.headers.get("etag") ?? "", body } : { kind: "error", message: UNREADABLE };
    }
    const { error } = (await response.json().catch(() => ({}))) as { error?: unknown };
    return { kind: "error", message: typeof error === "string" ? error : "서버에서 문제가 생겼어요." };
  } catch {
    return { kind: "offline", message: "서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요." };
  }
}

let opened: { account: string; store: JapaneseStore; readAt: number } | null = null;

/** 일본어 화면을 처음 열 때 만든다. 영어만 쓰는 동안에는 받지 않는다. */
export function openJapanese(account: string): JapaneseStore {
  if (opened?.account !== account) {
    opened = {
      account,
      store: new JapaneseStore({
        fetch: fetchJapanese,
        loadKept: () => loadKeptJapanese(account),
        keep: (japanese) => keepJapanese(account, japanese),
      }),
      readAt: 0,
    };
    const { store } = opened;
    const recheck = () => {
      if (opened?.store === store && document.visibilityState === "visible") refreshJapanese();
    };
    document.addEventListener("visibilitychange", recheck);
    window.addEventListener("focus", recheck);
    window.addEventListener("online", () => {
      if (opened?.store === store) refreshJapanese(store.snapshot().problem !== null);
    });
  }
  refreshJapanese();
  return opened!.store;
}

/** now면 시간을 따지지 않고 읽는다. */
export function refreshJapanese(now = false): void {
  if (!opened || (!now && Date.now() - opened.readAt < RECHECK_MS)) return;
  opened.readAt = Date.now();
  void opened.store.refresh();
}
