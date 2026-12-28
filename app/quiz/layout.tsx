import type { ReactNode } from "react";
import { AppNav } from "@/app/app-nav";
import { RecordsProvider } from "@/app/records";
import { WordsProvider } from "@/app/words/words-context";
import { accountOf } from "@/lib/auth/account";
import { requireOwner } from "@/lib/auth/owner";
import "./quiz.css";

export default async function QuizLayout({ children }: { children: ReactNode }) {
  const account = accountOf(await requireOwner());
  return (
    <div className="app">
      <RecordsProvider account={account}>
        <WordsProvider>{children}</WordsProvider>
      </RecordsProvider>
      <AppNav />
    </div>
  );
}
