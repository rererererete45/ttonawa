import type { Metadata } from "next";
import { SettingsScreen } from "@/app/settings/settings-screen";
import { requireOwner } from "@/lib/auth/owner";

export const metadata: Metadata = { title: "설정 | 슬쩍" };

export default async function SettingsPage() {
  await requireOwner();
  return <SettingsScreen />;
}
