import type { Metadata } from "next";
import { StatsScreen } from "@/app/stats/stats-screen";
import { requireOwner } from "@/lib/auth/owner";

export const metadata: Metadata = { title: "일본어 기록 | 슬쩍" };

export default async function JapaneseStatsPage() {
  await requireOwner();
  return <StatsScreen />;
}
