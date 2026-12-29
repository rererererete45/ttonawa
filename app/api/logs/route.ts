import { checkAccount, ownerOnly, privateJson, readJsonObject, RequestError } from "@/lib/http";
import { readEntries } from "@/lib/logs/input";
import { MAX_PUSH_BYTES } from "@/lib/logs/rules";
import { getSheetsClient } from "@/lib/store";
import { appendLogs, readLogs } from "@/lib/store/logs";

/** after행 뒤의 기록. last는 그 행의 log_id다. 처음이면 둘 다 보내지 않는다. */
export function GET(request: Request): Promise<Response> {
  return ownerOnly(async (owner) => {
    const query = new URL(request.url).searchParams;
    checkAccount(owner, query.get("account"));
    const after = query.get("after") ?? "1";
    const last = query.get("last") ?? "";
    if (!/^[1-9]\d{0,7}$/.test(after) || last.length > 200) {
      throw new RequestError(400, "invalid_query", "읽을 자리가 올바르지 않아요.");
    }
    return privateJson(await readLogs(getSheetsClient(), Number(after), last));
  });
}

/** 기록을 추가한다. 시트에 있는 것이 확인된 log_id만 saved로 돌려준다. */
export function POST(request: Request): Promise<Response> {
  return ownerOnly(async (owner) => {
    const body = await readJsonObject(request, MAX_PUSH_BYTES);
    checkAccount(owner, body.account);
    const { entries, rejected } = readEntries(body.entries);
    await appendLogs(getSheetsClient(), entries);
    return privateJson({ saved: entries.map(({ log_id }) => log_id), rejected });
  });
}
