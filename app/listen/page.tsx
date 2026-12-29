import type { Metadata } from "next";
import { requireOwner } from "@/lib/auth/owner";

export const metadata: Metadata = { title: "듣기 | 또나와" };

/** 화면은 listen-panes.tsx가 주소를 보고 그린다. 여기서는 주인인지 확인만 한다. */
export default async function ListenPage() {
  await requireOwner();
  return null;
}
