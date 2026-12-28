import type { Metadata } from "next";
import { requireOwner } from "@/lib/auth/owner";
import { QuizScreen } from "./quiz-screen";

export const metadata: Metadata = { title: "시험 | 또나와" };

export default async function QuizPage() {
  await requireOwner();
  return <QuizScreen />;
}
