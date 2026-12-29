import { checkAccount, ownerOnly, privateJson, readJsonObject } from "@/lib/http";
import { getSheetsClient } from "@/lib/store";
import { replaceStates } from "@/lib/store/states";
import { MAX_STATES_BYTES, readStateRows } from "@/lib/study/states";

/** 기기가 기록에서 계산한 복습 상태의 사본을 통째로 바꿔 쓴다. */
export function PUT(request: Request): Promise<Response> {
  return ownerOnly(async (owner) => {
    const body = await readJsonObject(request, MAX_STATES_BYTES);
    checkAccount(owner, body.account);
    const rows = readStateRows(body.states);
    await replaceStates(getSheetsClient(), rows);
    return privateJson({ saved: rows.length });
  });
}
