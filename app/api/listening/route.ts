import { jsonWithEtag, ownerOnly } from "@/lib/http";
import type { ListeningResponse } from "@/lib/listening/rules";
import { getSheetsClient } from "@/lib/store";
import { loadListeningTable } from "@/lib/store/listening";

/** 듣기의 글과 시각 전체. 탭이 없으면 ready가 false다. */
export function GET(request: Request): Promise<Response> {
  return ownerOnly(async () => {
    const table = await loadListeningTable(getSheetsClient());
    const body: ListeningResponse = {
      articles: table?.articles ?? [], skipped: table?.skipped ?? [], ready: table !== null,
    };
    return jsonWithEtag(request, body);
  });
}
