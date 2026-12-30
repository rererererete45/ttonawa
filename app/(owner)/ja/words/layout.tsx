import type { ReactNode } from "react";
import { KanjiPanes } from "@/app/ja/kanji-panes";
import "@/app/words/words.css";

/** 펼친 일차와 찾던 말을 여기 두어, 한자를 열었다 돌아와도 보던 자리가 그대로다. */
export default function KanjiLayout({ children }: { children: ReactNode }) {
  return <KanjiPanes>{children}</KanjiPanes>;
}
