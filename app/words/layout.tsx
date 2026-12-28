import type { ReactNode } from "react";
import { AppNav } from "@/app/app-nav";
import { WordsProvider } from "./words-context";
import { WordsPanes } from "./words-panes";
import "./words.css";

/** 단어와 필터를 여기 두어, 단어를 열었다 돌아와도 보던 자리가 그대로다. */
export default function WordsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="app">
      <WordsProvider>
        <WordsPanes>{children}</WordsPanes>
      </WordsProvider>
      <AppNav />
    </div>
  );
}
