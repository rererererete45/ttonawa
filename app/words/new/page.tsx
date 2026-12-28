import type { Metadata } from "next";
import { requireOwner } from "@/lib/auth/owner";
import { NewWordScreen } from "./new-word-screen";

export const metadata: Metadata = { title: "단어 추가 | 또나와" };

export default async function NewWordPage() {
  await requireOwner();
  return <NewWordScreen />;
}
