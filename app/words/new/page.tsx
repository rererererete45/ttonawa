import type { Metadata } from "next";
import { requireOwner } from "@/lib/auth/owner";

export const metadata: Metadata = { title: "단어 추가 | 또나와" };

/** 화면은 words-panes.tsx가 주소를 보고 그린다. 여기서는 주인인지 확인만 한다. */
export default async function NewWordPage() {
  await requireOwner();
  return null;
}
