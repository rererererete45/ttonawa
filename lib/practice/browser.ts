// 실전 문제에 브라우저의 기능을 이어 준다. 화면을 옮겨 다녀도 하나만 쓴다.
import { keepQuestions, loadKeptQuestions } from "@/lib/offline/browser";
import { readJson, UNREADABLE } from "@/lib/packed";
import type { QuestionsResponse } from "./rules";
import { QuestionStore, type QuestionsResult } from "./store";

const TIMEOUT_MS = 45_000;
/** 문제는 거의 바뀌지 않는다. 앱으로 돌아왔을 때 이만큼 지났으면 다시 확인한다. */
const RECHECK_MS = 10 * 60_000;

async function fetchQuestions(etag: string | null): Promise<QuestionsResult> {
  try {
    const response = await fetch("/api/questions", {
      cache: "no-store",
      ...(etag && { headers: { "if-none-match": etag } }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === 401) return { kind: "signed_out" };
    if (response.status === 304) return { kind: "same" };
    if (response.ok) {
      const body = await readJson<QuestionsResponse>(response);
      return Array.isArray(body?.questions)
        ? { kind: "ok", etag: response.headers.get("etag") ?? "", body } : { kind: "error", message: UNREADABLE };
    }
    const { error } = (await response.json().catch(() => ({}))) as { error?: unknown };
    return { kind: "error", message: typeof error === "string" ? error : "서버에서 문제가 생겼어요." };
  } catch {
    return { kind: "offline" };
  }
}

let opened: { account: string; store: QuestionStore; readAt: number } | null = null;

export function openQuestions(account: string): QuestionStore {
  if (opened?.account !== account) {
    opened = {
      account,
      store: new QuestionStore({
        fetch: fetchQuestions,
        loadKept: () => loadKeptQuestions(account),
        keep: (questions) => keepQuestions(account, questions),
      }),
      readAt: 0,
    };
    const { store } = opened;
    const recheck = () => {
      if (opened?.store === store && document.visibilityState === "visible") refreshQuestions();
    };
    document.addEventListener("visibilitychange", recheck);
    window.addEventListener("focus", recheck);
    window.addEventListener("online", () => {
      // 끊긴 동안 읽지 못했을 때만 바로 다시 읽는다.
      if (opened?.store === store) refreshQuestions(store.snapshot().problem !== null);
    });
  }
  refreshQuestions();
  return opened!.store;
}

/** now면 시간을 따지지 않고 읽는다. */
export function refreshQuestions(now = false): void {
  if (!opened || (!now && Date.now() - opened.readAt < RECHECK_MS)) return;
  opened.readAt = Date.now();
  void opened.store.refresh();
}
