import type { Metadata } from "next";
import { requireOwner } from "@/lib/auth/owner";
import "@/app/quiz/practice/practice.css";
import { PracticeScreen } from "@/app/quiz/practice/practice-screen";

export const metadata: Metadata = { title: "실전 문제 | 또나와" };

export default async function PracticePage() {
  await requireOwner();
  return <PracticeScreen />;
}
