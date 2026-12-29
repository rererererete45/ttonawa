import { ownerOnly, RequestError } from "@/lib/http";
import { isArticleId } from "@/lib/listening/rules";
import { getSheetsClient } from "@/lib/store";
import { getDriveFiles } from "@/lib/store/drive";
import { audioFileOf } from "@/lib/store/listening";

/** 한 편의 음원. 화면이 기기에 저장하므로 브라우저의 캐시에는 남기지 않는다. */
export function GET(_request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  return ownerOnly(async () => {
    const { id } = await params;
    if (!isArticleId(id)) throw new RequestError(404, "not_found", "없는 음원이에요.");
    const audio = await getDriveFiles().read(await audioFileOf(getSheetsClient(), id));
    return new Response(audio, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "private, no-store" } });
  });
}
