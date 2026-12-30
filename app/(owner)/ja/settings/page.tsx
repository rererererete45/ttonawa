import type { Metadata } from "next";
import { SettingsScreen } from "@/app/settings/settings-screen";
import { requireOwner } from "@/lib/auth/owner";

export const metadata: Metadata = { title: "일본어 설정 | 슬쩍" };

export default async function JapaneseSettingsPage() {
  await requireOwner();
  return <SettingsScreen />;
}
