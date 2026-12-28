import { NextResponse, type NextRequest } from "next/server";
import { readOwner, unauthorizedResponse } from "@/lib/auth/verify";

/** 로그인하지 않아도 열리는 곳은 이 둘뿐이다. */
function isPublic(pathname: string): boolean {
  return pathname === "/signin" || pathname.startsWith("/api/auth/");
}

/** 바깥쪽 검사. 화면은 requireOwner(), API는 getOwner()로 각자 다시 확인한다. */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (isPublic(pathname) || (await readOwner(request.cookies))) {
    return NextResponse.next();
  }

  if (pathname === "/api" || pathname.startsWith("/api/")) {
    return unauthorizedResponse();
  }

  const signInUrl = new URL("/signin", request.url);
  signInUrl.searchParams.set("callbackUrl", pathname + search);
  return NextResponse.redirect(signInUrl);
}

export const config = {
  // 빌드된 정적 파일만 뺀 모든 경로를 검사한다. 새 경로는 자동으로 막힌다.
  matcher: ["/((?!_next/static/).*)"],
};
