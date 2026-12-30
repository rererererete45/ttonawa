import type { Metadata } from "next";
import { QuizScreen } from "@/app/quiz/quiz-screen";
import type { QuizScope } from "@/app/quiz/quiz-setup";
import { requireOwner } from "@/lib/auth/owner";

export const metadata: Metadata = { title: "일본어 시험 | 슬쩍" };

/** 영어 시험과 같은 화면이다. 무엇을 내는지는 틀(layout.tsx)이 정한다. */
export default async function JapaneseQuizPage({ searchParams }: PageProps<"/ja/quiz">) {
  await requireOwner();
  const { scope: asked } = await searchParams;
  const scope: QuizScope = asked === "wrong" || asked === "today" ? asked : "range";
  return <QuizScreen key={scope} initialScope={scope} />;
}
