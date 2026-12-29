import type { Metadata } from "next";
import { AppNav } from "@/app/app-nav";
import { DeviceProvider } from "@/app/device-provider";
import { accountOf } from "@/lib/auth/account";
import { requireOwner } from "@/lib/auth/owner";
import { SettingsScreen } from "./settings-screen";

export const metadata: Metadata = { title: "설정 | 또나와" };

export default async function SettingsPage() {
  const account = accountOf(await requireOwner());
  return (
    <div className="app">
      <DeviceProvider account={account}>
        <SettingsScreen />
      </DeviceProvider>
      <AppNav />
    </div>
  );
}
