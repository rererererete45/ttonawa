import type { Metadata } from "next";
import { requireOwner } from "@/lib/auth/owner";
import { QuizScreen } from "@/app/quiz/quiz-screen";
import type { QuizScope } from "@/app/quiz/quiz-setup";

export const metadata: Metadata = { title: "단어 시험 | 또나와" };

/** `/quiz?scope=wrong`으로 열면 오답노트가, `/quiz?scope=today`로 열면 오늘의 추천이 골라져 있다. */
export default async function QuizPage({ searchParams }: PageProps<"/quiz">) {
  await requireOwner();
  const { scope: asked } = await searchParams;
  const scope: QuizScope = asked === "wrong" || asked === "today" ? asked : "range";
  return <QuizScreen key={scope} initialScope={scope} />;
}
