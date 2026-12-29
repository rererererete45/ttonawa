// 기기에서 기록 API를 부르는 곳. 상태와 설정 API도 여기의 callApi로 부른다.
// 무엇이 확실하고 무엇을 모르는지 나눠서 돌려준다.
import { clock } from "@/lib/clock";
import type { LogEntry, LogPage, PushResult } from "./rules";

/** 이 시간이 지나면 끊는다. 끊어도 서버는 일을 계속할 수 있다. */
export const REQUEST_TIMEOUT_MS = 40_000;

/** 기기가 시트를 어디까지 읽었는가 */
export interface Cursor {
  row: number;
  last: string;
}

export type ApiFailure =
  | { kind: "signed_out" }
  /** 지금 로그인한 계정의 기록이 아니다. */
  | { kind: "other_account" }
  /** 처리되지 않은 것이 확실하다. */
  | { kind: "failed"; message: string }
  /** 처리됐는지 알 수 없다. */
  | { kind: "unknown"; message: string };

export type ApiResult<T> = { kind: "ok"; body: T } | ApiFailure;

export interface LogsApi {
  pull: (account: string, cursor: Cursor | null) => Promise<ApiResult<LogPage>>;
  push: (account: string, entries: readonly LogEntry[]) => Promise<ApiResult<PushResult>>;
}

export async function callApi<T>(
  isBody: (body: Partial<T>) => boolean,
  path: string,
  init: RequestInit = {},
): Promise<ApiResult<T>> {
  const lost = { kind: "unknown", message: "서버에 연결하지 못했어요." } as const;
  let status: number;
  let body: Partial<T> & { code?: unknown; error?: unknown };
  try {
    const sentAt = Date.now();
    const response = await fetch(path, {
      cache: "no-store",
      ...init,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    clock.observe(response.headers.get("date"), sentAt, Date.now());
    status = response.status;
    body = ((await response.json()) as typeof body | null) ?? {};
  } catch {
    // 보내다 끊겼는지 답을 받다 끊겼는지 구분할 수 없다.
    return lost;
  }
  if (status === 200) return isBody(body) ? { kind: "ok", body: body as T } : lost;
  if (status === 401) return { kind: "signed_out" };
  if (body.code === "other_account") return { kind: "other_account" };
  const message = typeof body.error === "string" ? body.error : "서버에서 문제가 생겼어요.";
  // 우리 서버가 이유를 알려 준 실패만 저장되지 않았다고 믿는다.
  const certain =
    typeof body.code === "string" && !["write_unknown", "internal"].includes(body.code);
  return { kind: certain ? "failed" : "unknown", message };
}

export const logsApi: LogsApi = {
  pull(account, cursor) {
    const query = new URLSearchParams({ account });
    if (cursor) {
      query.set("after", String(cursor.row));
      query.set("last", cursor.last);
    }
    return callApi<LogPage>(({ entries }) => Array.isArray(entries), `/api/logs?${query}`);
  },
  push: (account, entries) =>
    callApi<PushResult>(
      ({ saved, rejected }) => Array.isArray(saved) && Array.isArray(rejected),
      "/api/logs",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ account, entries }),
      },
    ),
};
