import { checkAccount, ownerOnly, privateJson, readJsonObject } from "@/lib/http";
import { getSheetsClient } from "@/lib/store";
import { tuneMemory } from "@/lib/store/memory";

/** 기록 만 건을 맞추는 데 10초쯤 걸린다. */
export const maxDuration = 60;

/** 기억의 모양을 내 기록에 맞추고, 바뀐 설정을 돌려준다. */
export function POST(request: Request): Promise<Response> {
  return ownerOnly(async (owner) => {
    const { account } = await readJsonObject(request);
    checkAccount(owner, account);
    return privateJson({ settings: await tuneMemory(getSheetsClient()) });
  });
}
