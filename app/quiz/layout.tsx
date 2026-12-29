import type { ReactNode } from "react";
import { AppNav } from "@/app/app-nav";
import { DeviceProvider } from "@/app/device-provider";
import { accountOf } from "@/lib/auth/account";
import { requireOwner } from "@/lib/auth/owner";
import "./quiz.css";

export default async function QuizLayout({ children }: { children: ReactNode }) {
  const account = accountOf(await requireOwner());
  return (
    <div className="app">
      <DeviceProvider account={account}>{children}</DeviceProvider>
      <AppNav />
    </div>
  );
}
