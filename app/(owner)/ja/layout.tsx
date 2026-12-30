import type { ReactNode } from "react";
import { JapaneseProvider } from "@/app/ja/japanese-context";
import { accountOf } from "@/lib/auth/account";
import { requireOwner } from "@/lib/auth/owner";
import "@/app/ja/japanese.css";

/** 일본어 화면의 틀. 여기 안에서는 단어, 기록, 추천이 모두 일본어 것이다. */
export default async function JapaneseLayout({ children }: { children: ReactNode }) {
  return <JapaneseProvider account={accountOf(await requireOwner())}>{children}</JapaneseProvider>;
}
