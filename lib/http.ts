// API가 함께 쓰는 틀: 주인 확인, 요청 읽기, 오류를 정해진 JSON으로 바꾸기
import "server-only";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { accountOf } from "@/lib/auth/account";
import { getOwner } from "@/lib/auth/owner";
import type { Owner } from "@/lib/auth/verify";
import { unauthorizedResponse } from "@/lib/auth/verify";
import { getAuthEnv } from "@/lib/env";
import { PACKED, wantsPacked } from "@/lib/packed";
import { StoreError, type StoreErrorCode } from "@/lib/store";
import { InputError } from "@/lib/words/input";

const DEFAULT_BODY_BYTES = 16 * 1024;

/** 요청이 잘못됐을 때 낸다. 메시지는 그대로 화면에 나온다. */
export class RequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "RequestError";
  }
}

const STORE_STATUS: Record<StoreErrorCode, number> = {
  not_found: 404,
  corrupt_data: 409,
  // 로그인한 사람이 아니라 이 서버가 시트에 접근하지 못한 것이라 403을 쓰지 않는다.
  access_denied: 502,
  not_initialized: 503,
  unavailable: 503,
  // 시트의 응답을 끝까지 받지 못했다. 저장됐을 수도 있다.
  write_unknown: 504,
};

export function privateJson(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

/**
 * 내용의 지문을 ETag로 붙이고, 기기가 가진 것과 같으면 본문 없이 304를 준다.
 * updated_at으로 비교하지 않으므로 시트에서 직접 고친 내용도 바뀐 것으로 본다.
 */
export function jsonWithEtag(request: Request, body: unknown): Response {
  const text = JSON.stringify(body);
  const etag = `"${createHash("sha256").update(text).digest("base64url")}"`;
  // 단어는 기기 저장소에만 둔다. 브라우저의 캐시에 남으면 로그아웃해도 지울 수 없다.
  const headers = { ETag: etag, "Cache-Control": "private, no-store" };
  // 압축하는 서버가 앞에 W/를 붙일 수 있다.
  const known = (request.headers.get("if-none-match") ?? "")
    .split(",")
    .map((each) => each.trim().replace(/^W\//, ""));
  return known.includes(etag) || known.includes("*")
    ? new Response(null, { status: 304, headers })
    : pack(request, text, { ...headers, "Content-Type": "application/json" });
}

/** 이보다 크고 화면이 풀 수 있다고 하면 줄여 보낸다. */
const PACK_FROM = 1_000_000;
function pack(request: Request, text: string, headers: Record<string, string>): Response {
  if (text.length < PACK_FROM || !wantsPacked(request)) return new Response(text, { headers });
  // 이미 줄인 것이라 다른 서버가 또 줄이지 않게 JSON이라고 적지 않는다.
  return new Response(gzipSync(text), { headers: { ...headers, "Content-Type": "application/gzip", [PACKED]: "gzip" } });
}

function errorResponse(error: unknown): Response {
  if (error instanceof InputError) {
    return privateJson({ error: error.message, code: "invalid_input", fields: error.fields }, 400);
  }
  if (error instanceof RequestError) {
    return privateJson({ error: error.message, code: error.code }, error.status);
  }
  if (error instanceof StoreError) {
    return privateJson({ error: error.message, code: error.code }, STORE_STATUS[error.code]);
  }
  // 예상하지 못한 오류에는 무엇이 들어 있을지 몰라 응답에도 로그에도 내용을 넣지 않는다.
  console.error("API에서 예상하지 못한 오류가 났습니다.");
  return privateJson({ error: "서버에서 문제가 생겼어요.", code: "internal" }, 500);
}

/** 모든 API는 이것으로 감싼다. proxy와 별개로 주인인지 다시 확인하고, 오류를 JSON으로 바꾼다. */
export async function ownerOnly(run: (owner: Owner) => Promise<Response>): Promise<Response> {
  const owner = await getOwner();
  if (!owner) return unauthorizedResponse();
  try {
    return await run(owner);
  } catch (error) {
    return errorResponse(error);
  }
}

/** 기기의 기록이 지금 로그인한 계정의 것인지 본다. 화면을 연 뒤 다른 계정으로 바뀌었을 수 있다. */
export function checkAccount(owner: Owner, account: unknown): void {
  if (account !== accountOf(owner)) {
    throw new RequestError(409, "other_account", "다른 계정의 기록이에요.");
  }
}

async function readText(request: Request, maxBytes: number): Promise<string> {
  // Content-Length가 없거나 틀릴 수 있어 읽으면서 센다.
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const reader = request.body?.getReader();
  let size = 0;
  let text = "";
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new RequestError(413, "too_large", "보낸 내용이 너무 커요.");
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

/** 쓰기 요청이 이 앱의 화면에서 왔는지 확인하고 JSON 객체를 읽는다. */
export async function readJsonObject(
  request: Request,
  maxBytes = DEFAULT_BODY_BYTES,
): Promise<Record<string, unknown>> {
  // 다른 사이트가 로그인 쿠키를 빌려 쓰지 못하게 한다. Origin이 없어도 거절한다.
  if (request.headers.get("origin") !== new URL(getAuthEnv().NEXTAUTH_URL).origin) {
    throw new RequestError(403, "bad_origin", "이 앱의 화면에서 보낸 요청이 아니에요.");
  }
  const type = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (type !== "application/json") {
    throw new RequestError(415, "unsupported_media_type", "JSON으로만 보낼 수 있어요.");
  }
  let body: unknown;
  try {
    body = JSON.parse(await readText(request, maxBytes));
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError(400, "invalid_json", "보낸 내용이 올바른 JSON이 아니에요.");
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new RequestError(400, "invalid_json", "JSON 객체 하나를 보내 주세요.");
  }
  return body as Record<string, unknown>;
}
