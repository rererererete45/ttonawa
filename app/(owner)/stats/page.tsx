import type { Metadata } from "next";
import { StatsScreen } from "@/app/stats/stats-screen";
import { requireOwner } from "@/lib/auth/owner";

export const metadata: Metadata = { title: "기록 | 또나와" };

export default async function StatsPage() {
  await requireOwner();
  return <StatsScreen />;
}
