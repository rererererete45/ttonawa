import type { Metadata } from "next";
import { requireOwner } from "@/lib/auth/owner";
import { QuizScreen } from "./quiz-screen";

export const metadata: Metadata = { title: "시험 | 또나와" };

/** `/quiz?scope=wrong`으로 열면 오답노트가 골라져 있다. */
export default async function QuizPage({ searchParams }: PageProps<"/quiz">) {
  await requireOwner();
  const scope = (await searchParams).scope === "wrong" ? "wrong" : "range";
  return <QuizScreen key={scope} initialScope={scope} />;
}
