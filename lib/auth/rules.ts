function normalizeEmail(email: string | null | undefined): string {
  return email?.trim().toLowerCase() ?? "";
}

/** 허용 이메일이 비어 있으면 누구도 통과하지 못한다. */
export function isAllowedEmail(
  email: string | null | undefined,
  allowedEmail: string | null | undefined,
): boolean {
  const allowed = normalizeEmail(allowedEmail);
  return allowed !== "" && normalizeEmail(email) === allowed;
}

/** Google이 확인한(email_verified) 이메일이면서 허용 이메일일 때만 참이다. */
export function canSignIn(
  profile: { email?: string; email_verified?: unknown } | undefined,
  allowedEmail: string | null | undefined,
): boolean {
  return (
    profile?.email_verified === true &&
    isAllowedEmail(profile.email, allowedEmail)
  );
}

/**
 * 로그인 뒤 이동할 주소. 이 앱의 주소가 아니면 홈으로 보낸다.
 * 경로만 돌려주면 `//evil.example`처럼 다른 사이트가 될 수 있어 전체 주소를 돌려준다.
 */
export function safeCallbackUrl(
  url: string | undefined,
  baseUrl: string,
): string {
  const home = new URL("/", baseUrl);
  if (!url) return home.href;
  try {
    const target = new URL(url, home);
    return target.origin === home.origin ? target.href : home.href;
  } catch {
    return home.href;
  }
}
