// 큰 JSON을 줄여 주고받는 약속. 서버와 화면이 함께 쓴다 (명세서 9장).
//
// Vercel은 함수의 응답을 4.5MB까지만 보내서, 그보다 커질 수 있는 듣기의 글은 줄여야 한다. 그런데 Next는 라우트가
// 적은 Content-Encoding을 지운다(next/dist/server/send-response.js의 FORBIDDEN_HEADERS). 그 머리글을 믿고 줄여
// 보내면 브라우저가 풀지 못해, 앱이 새 글을 끝내 읽지 못한다. 그래서 따로 정한 머리글로 알리고 화면이 직접 푼다.

export const PACKED = "x-packed";
const GZIP = "gzip";

/** 풀 수 있는 브라우저만 줄여 달라고 한다. 예전 버전의 화면은 이 머리글을 보내지 않아 줄이지 않은 것을 받는다. */
export const askPacked = (): Record<string, string> =>
  typeof DecompressionStream === "undefined" ? {} : { [PACKED]: GZIP };
export const wantsPacked = (request: Request): boolean => request.headers.get(PACKED) === GZIP;

/** 받은 JSON. 받다가 끊기면 그대로 던지고, 다 받았는데 JSON이 아니면 null이다. 둘은 까닭도 할 일도 다르다. */
export async function readJson<T>(response: Response): Promise<T | null> {
  const raw = response.headers.get(PACKED) === GZIP && response.body
    ? new Response(response.body.pipeThrough(new DecompressionStream(GZIP)))
    : response;
  const text = await raw.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}
export const UNREADABLE = "서버가 보낸 내용을 읽지 못했어요.";
