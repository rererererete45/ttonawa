"use client";

import type { ReactNode } from "react";
import { OfflineProvider } from "./offline";
import { PracticeProvider } from "./practice";
import { RecordsProvider } from "./records";
import { StudyProvider } from "./study";
import { WordsProvider } from "./words/words-context";

/** 로그인한 화면은 모두 이것으로 감싼다. 어느 화면으로 열어도 단어, 기록, 추천, 오프라인이 함께 준비된다. */
export function DeviceProvider({ account, children }: { account: string; children: ReactNode }) {
  return (
    <RecordsProvider account={account}>
      <WordsProvider account={account}>
        <PracticeProvider account={account}>
          <StudyProvider account={account}>
            <OfflineProvider account={account}>{children}</OfflineProvider>
          </StudyProvider>
        </PracticeProvider>
      </WordsProvider>
    </RecordsProvider>
  );
}
