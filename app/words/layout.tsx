import type { ReactNode } from "react";
import { AppNav } from "@/app/app-nav";
import { DeviceProvider } from "@/app/device-provider";
import { accountOf } from "@/lib/auth/account";
import { requireOwner } from "@/lib/auth/owner";
import { WordsPanes } from "./words-panes";
import "./words.css";

/** 단어와 필터를 여기 두어, 단어를 열었다 돌아와도 보던 자리가 그대로다. */
export default async function WordsLayout({ children }: { children: ReactNode }) {
  const account = accountOf(await requireOwner());
  return (
    <div className="app">
      <DeviceProvider account={account}>
        <WordsPanes>{children}</WordsPanes>
      </DeviceProvider>
      <AppNav />
    </div>
  );
}
