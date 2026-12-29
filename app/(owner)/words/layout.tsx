import type { ReactNode } from "react";
import { WordsPanes } from "@/app/words/words-panes";
import "@/app/words/words.css";

/** 단어와 필터를 여기 두어, 단어를 열었다 돌아와도 보던 자리가 그대로다. */
export default function WordsLayout({ children }: { children: ReactNode }) {
  return <WordsPanes>{children}</WordsPanes>;
}
