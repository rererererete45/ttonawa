import "server-only";
import type { NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { getAuthEnv, getAuthSetupMessage } from "@/lib/env";
import { sessionCookieName } from "./cookies";
import { isAllowedEmail } from "./rules";

export interface Owner {
  email: string;
}

/**
 * 세션 쿠키를 풀어 소유자인지 확인한다. 요청마다 ALLOWED_EMAIL과 다시 비교하므로
 * 허용 이메일을 바꾸면 예전 세션은 바로 막힌다. 설정이 비어 있으면 모두 거부한다.
 */
export async function readOwner(
  cookies: Pick<NextRequest["cookies"], "getAll">,
): Promise<Owner | null> {
  if (getAuthSetupMessage()) return null;
  const env = getAuthEnv();

  const token = await getToken({
    // 쿠키만 본다. Authorization 헤더로 들어온 토큰은 받지 않는다.
    req: { cookies, headers: new Headers() } as unknown as NextRequest,
    // v4는 AUTH_SECRET보다 NEXTAUTH_SECRET을 먼저 찾으므로 직접 넘긴다.
    secret: env.AUTH_SECRET,
    cookieName: sessionCookieName(env.NEXTAUTH_URL),
  });

  return token?.email && isAllowedEmail(token.email, env.ALLOWED_EMAIL)
    ? { email: token.email }
    : null;
}

export function unauthorizedResponse(): Response {
  return Response.json(
    { error: getAuthSetupMessage() ?? "로그인이 필요해요." },
    { status: 401, headers: { "Cache-Control": "private, no-store" } },
  );
}
