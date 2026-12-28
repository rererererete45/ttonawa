import "server-only";

const AUTH_ENV_NAMES = [
  "AUTH_SECRET",
  "AUTH_GOOGLE_ID",
  "AUTH_GOOGLE_SECRET",
  "ALLOWED_EMAIL",
  "NEXTAUTH_URL",
] as const;

export type AuthEnv = Record<(typeof AUTH_ENV_NAMES)[number], string>;

function findMissing(names: readonly string[]): string[] {
  return names.filter((name) => !process.env[name]?.trim());
}

function missingMessage(names: string[]): string {
  return `환경변수가 비어 있습니다: ${names.join(", ")}`;
}

/**
 * 묶음 하나만 검사해서 읽는다. 로그인은 시트 변수가 비어 있어도 동작해야 한다.
 * import할 때가 아니라 호출할 때 검사하므로 키가 없어도 빌드된다.
 * 오류에는 변수 이름만 넣고 값은 넣지 않는다.
 */
export function readEnv<Name extends string>(
  names: readonly Name[],
): Record<Name, string> {
  const missing = findMissing(names);
  if (missing.length > 0) throw new Error(missingMessage(missing));

  return Object.fromEntries(
    names.map((name) => [name, process.env[name]!.trim()]),
  ) as Record<Name, string>;
}

/** 로그인에 필요한 변수 */
export function getAuthEnv(): AuthEnv {
  return readEnv(AUTH_ENV_NAMES);
}

/** 로그인 변수가 비었거나 앱 주소가 잘못됐으면 안내 문장을, 모두 맞으면 null을 돌려준다. */
export function getAuthSetupMessage(): string | null {
  const missing = findMissing(AUTH_ENV_NAMES);
  const problem = missing.length > 0 ? missingMessage(missing) : appUrlProblem();
  return problem && `로그인 설정이 끝나지 않았어요. ${problem}`;
}

/** 배포할 때 .env.local의 localhost 주소를 그대로 옮기기 쉬워 Vercel에서는 https만 받는다. */
function appUrlProblem(): string | null {
  const protocol = URL.parse(process.env.NEXTAUTH_URL!.trim())?.protocol;
  if (protocol === "https:") return null;
  if (process.env.VERCEL) {
    return "NEXTAUTH_URL은 https://로 시작하는 배포한 앱의 주소여야 합니다.";
  }
  return protocol === "http:"
    ? null
    : "NEXTAUTH_URL은 http://나 https://로 시작하는 주소여야 합니다.";
}
