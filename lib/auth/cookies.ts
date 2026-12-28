import type { CookiesOptions } from "next-auth";

/**
 * 브라우저 쿠키는 포트를 구분하지 않는다. 기본 이름을 쓰면 localhost의 다른 next-auth 앱과
 * 서로 로그아웃시키므로 모든 쿠키에 이 앱의 이름을 붙인다 (명세서 13.2).
 */
const PREFIX = "ttonawa";

/** NEXTAUTH_URL이 https면 https로만 오가는 쿠키를 쓴다. */
export function usesSecureCookies(appUrl: string): boolean {
  return new URL(appUrl).protocol === "https:";
}

/** 로그인 옵션과 getToken이 함께 쓴다. 이름이 다르면 로그인해도 막힌다. */
export function sessionCookieName(appUrl: string): string {
  return `${usesSecureCookies(appUrl) ? "__Secure-" : ""}${PREFIX}.session-token`;
}

export function authCookies(appUrl: string): CookiesOptions {
  const secure = usesSecureCookies(appUrl);
  const options = { httpOnly: true, sameSite: "lax", path: "/", secure } as const;
  const name = (rest: string) => `${secure ? "__Secure-" : ""}${PREFIX}.${rest}`;
  /** 로그인하는 동안만 쓴다. */
  const shortLived = { ...options, maxAge: 15 * 60 };

  return {
    sessionToken: { name: sessionCookieName(appUrl), options },
    callbackUrl: { name: name("callback-url"), options },
    csrfToken: { name: `${secure ? "__Host-" : ""}${PREFIX}.csrf-token`, options },
    pkceCodeVerifier: { name: name("pkce.code_verifier"), options: shortLived },
    state: { name: name("state"), options: shortLived },
    nonce: { name: name("nonce"), options },
  };
}
