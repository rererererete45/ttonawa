import { callApi, type ApiResult } from "@/lib/logs/client";
import type { StateRow } from "./states";

/** 복습 상태의 사본을 통째로 바꿔 쓴다. */
export const putStates = (account: string, states: readonly StateRow[]): Promise<ApiResult<{ saved: number }>> =>
  callApi<{ saved: number }>(({ saved }) => typeof saved === "number", "/api/states", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ account, states }),
  });
