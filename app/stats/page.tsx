import type { Metadata } from "next";
import { AppNav } from "@/app/app-nav";
import { DeviceProvider } from "@/app/device-provider";
import { accountOf } from "@/lib/auth/account";
import { requireOwner } from "@/lib/auth/owner";
import { StatsScreen } from "./stats-screen";

export const metadata: Metadata = { title: "기록 | 또나와" };

export default async function StatsPage() {
  const account = accountOf(await requireOwner());
  return (
    <div className="app">
      <DeviceProvider account={account}>
        <StatsScreen />
      </DeviceProvider>
      <AppNav />
    </div>
  );
}
