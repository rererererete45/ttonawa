"use client";

import { signIn } from "next-auth/react";

export function SignInButton({ callbackUrl }: { callbackUrl: string }) {
  return (
    <button type="button" className="primary" onClick={() => signIn("google", { callbackUrl })}>
      Google로 로그인
    </button>
  );
}
