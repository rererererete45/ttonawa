import type { ReactNode } from "react";
import { AppNav } from "@/app/app-nav";
import { WordsProvider } from "@/app/words/words-context";
import "./quiz.css";

export default function QuizLayout({ children }: { children: ReactNode }) {
  return (
    <div className="app">
      <WordsProvider>{children}</WordsProvider>
      <AppNav />
    </div>
  );
}
