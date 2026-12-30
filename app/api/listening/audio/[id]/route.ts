import { ownerOnly, RequestError } from "@/lib/http";
import { AUDIO_AT, isArticleId } from "@/lib/listening/rules";
import { getSheetsClient } from "@/lib/store";
import { getDriveFiles } from "@/lib/store/drive";
import { audioOf } from "@/lib/store/listening";

/** `?from=12.5&to=40`이면 그 시각이 든 부분만 달라는 것이다. */
function readRange(url: string): [number, number] | null {
  const { searchParams } = new URL(url);
  if (!searchParams.has("from") && !searchParams.has("to")) return null;
  const [from, to] = [searchParams.get("from"), searchParams.get("to")].map((text) => Number(text || NaN));
  if (!(from >= 0 && to > from && to < 24 * 60 * 60)) {
    throw new RequestError(400, "invalid_input", "음원의 시각이 올바르지 않아요.");
  }
  return [from, to];
}

/** 한 편의 음원이나 그 한 부분. 화면이 기기에 저장하므로 브라우저의 캐시에는 남기지 않는다. */
export function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  return ownerOnly(async () => {
    const { id } = await params;
    if (!isArticleId(id)) throw new RequestError(404, "not_found", "없는 음원이에요.");
    const range = readRange(request.url);
    const place = await audioOf(getSheetsClient(), id);
    const drive = getDriveFiles();
    const { body, bytes, at } = range
      ? await drive.openBetween(place, ...range) : { ...(await drive.open(place)), at: null };
    return new Response(body, {
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "private, no-store",
        // 중간에 끊긴 것을 화면이 알아채고 기기에 저장하지 않게 한다.
        ...(bytes !== null && { "X-Audio-Bytes": String(bytes) }),
        // 한 부분이면 첫 바이트의 시각. 비트레이트가 바뀌는 음원은 전체를 보내고 적지 않는다.
        ...(at !== null && { [AUDIO_AT]: at.toFixed(6) }),
      },
    });
  });
}
