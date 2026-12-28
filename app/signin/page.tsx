import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getOwner } from "@/lib/auth/owner";
import { safeCallbackUrl } from "@/lib/auth/rules";
import { getAuthEnv, getAuthSetupMessage } from "@/lib/env";
import { SignInButton } from "./sign-in-button";

export const metadata: Metadata = { title: "로그인 | 또나와" };

function errorMessage(error: string): string {
  return error === "AccessDenied"
    ? "이 계정으로는 들어올 수 없어요. 허용된 Google 계정으로 다시 로그인해 주세요."
    : "로그인하지 못했어요. 잠시 뒤 다시 시도해 주세요.";
}

export default async function SignInPage({ searchParams }: PageProps<"/signin">) {
  const { callbackUrl, error } = await searchParams;

  const setupMessage = getAuthSetupMessage();
  if (setupMessage) {
    return (
      <main className="cover">
        <h1>또나와</h1>
        <p role="alert">{setupMessage}</p>
      </main>
    );
  }

  const target = safeCallbackUrl(
    typeof callbackUrl === "string" ? callbackUrl : undefined,
    getAuthEnv().NEXTAUTH_URL,
  );
  if (await getOwner()) redirect(target);

  return (
    <main className="cover">
      <h1>또나와</h1>
      {typeof error === "string" && <p role="alert">{errorMessage(error)}</p>}
      <SignInButton callbackUrl={target} />
    </main>
  );
}
