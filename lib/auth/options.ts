import "server-only";
import type { AuthOptions } from "next-auth";
import { decode } from "next-auth/jwt";
import GoogleProvider, { type GoogleProfile } from "next-auth/providers/google";
import { getAuthEnv } from "@/lib/env";
import { authCookies, usesSecureCookies } from "./cookies";
import { canSignIn, isAllowedEmail, safeCallbackUrl } from "./rules";

/** 호출할 때 환경변수를 읽는다. 비어 있으면 오류를 낸다. */
export function getAuthOptions(): AuthOptions {
  const env = getAuthEnv();

  return {
    // v4는 AUTH_ 이름을 모두 알아서 읽지 않으므로 직접 넘긴다.
    secret: env.AUTH_SECRET,
    providers: [
      GoogleProvider({
        clientId: env.AUTH_GOOGLE_ID,
        clientSecret: env.AUTH_GOOGLE_SECRET,
        // 거부된 뒤 다른 계정을 고를 수 있게 항상 계정 선택 화면을 띄운다.
        authorization: { params: { prompt: "select_account" } },
      }),
    ],
    session: { strategy: "jwt" },
    useSecureCookies: usesSecureCookies(env.NEXTAUTH_URL),
    cookies: authCookies(env.NEXTAUTH_URL),
    jwt: {
      // /api/auth/session도 다른 이메일의 예전 세션을 받지 않게 한다.
      async decode(params) {
        const token = await decode(params);
        return isAllowedEmail(token?.email, env.ALLOWED_EMAIL) ? token : null;
      },
    },
    // 기본 로거는 오류 객체를 통째로 찍어 토큰이나 이메일이 섞일 수 있다. 오류 이름만 남긴다.
    logger: {
      error: (code) => console.error(`로그인 오류: ${code}`),
      warn: (code) => console.warn(`로그인 경고: ${code}`),
      debug: () => {},
    },
    pages: { signIn: "/signin", error: "/signin" },
    callbacks: {
      signIn: ({ account, profile }) =>
        account?.provider === "google" &&
        canSignIn(profile as GoogleProfile | undefined, env.ALLOWED_EMAIL),
      redirect: ({ url, baseUrl }) => safeCallbackUrl(url, baseUrl),
    },
  };
}
