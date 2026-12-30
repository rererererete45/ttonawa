import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { CSSProperties } from "react";
import { getOwner } from "@/lib/auth/owner";
import { safeCallbackUrl } from "@/lib/auth/rules";
import { getAuthEnv, getAuthSetupMessage } from "@/lib/env";
import { SignInButton } from "./sign-in-button";

export const metadata: Metadata = { title: "로그인 | 슬쩍" };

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
        <Cover />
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
      <Cover />
      {typeof error === "string" && <p role="alert">{errorMessage(error)}</p>}
      <SignInButton callbackUrl={target} />
    </main>
  );
}

/** 카드 묶음으로 만든 표지 */
function Cover() {
  return (
    <div className="deck">
      <i className="edge" style={{ "--depth": 1 } as CSSProperties} />
      <i className="edge" style={{ "--depth": 2 } as CSSProperties} />
      <div className="card">
        <div className="face">
          <h1>슬쩍</h1>
          <p>잊을 만하면 슬쩍, 나만의 토익 단어장</p>
        </div>
      </div>
    </div>
  );
}
