import type { ReactNode } from "react";
import "@/app/quiz/quiz.css";
import "@/app/quiz/practice/practice.css";
import { ListenPanes } from "@/app/listen/listen-panes";
import "@/app/listen/listen.css";
import { accountOf } from "@/lib/auth/account";
import { requireOwner } from "@/lib/auth/owner";

export default async function ListenLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <ListenPanes account={accountOf(await requireOwner())} />
      {children}
    </>
  );
}
