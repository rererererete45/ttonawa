import type { Metadata } from "next";
import { JapaneseToday } from "@/app/ja/today";
import { requireOwner } from "@/lib/auth/owner";

export const metadata: Metadata = { title: "일본어 | 슬쩍" };

export default async function JapanesePage() {
  await requireOwner();
  return <JapaneseToday />;
}
