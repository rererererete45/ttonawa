import { jsonWithEtag, ownerOnly } from "@/lib/http";
import { getSheetsClient } from "@/lib/store";
import { loadJapanese } from "@/lib/store/japanese";

/** 일본어 한자와 낱말 전체. 탭이 없으면 ready가 false다. */
export const GET = (request: Request): Promise<Response> =>
  ownerOnly(async () => jsonWithEtag(request, await loadJapanese(getSheetsClient())));
