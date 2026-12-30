import { callApi, type ApiResult } from "@/lib/logs/client";
import { isSettings, type Settings } from "@/lib/settings/rules";
import type { StateRow } from "./states";

/** 복습 상태의 사본을 통째로 바꿔 쓴다. */
export const putStates = (account: string, states: readonly StateRow[]): Promise<ApiResult<{ saved: number }>> =>
  callApi<{ saved: number }>(({ saved }) => typeof saved === "number", "/api/states", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ account, states }),
  });

/** 서버가 기록으로 기억의 모양을 맞춘다. 바뀐 설정이 온다. */
export const tuneMemory = (account: string): Promise<ApiResult<{ settings: Settings }>> =>
  callApi<{ settings: Settings }>(({ settings }) => isSettings(settings), "/api/memory", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ account }),
  });
