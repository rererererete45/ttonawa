"use client";

import { useEffect, type ReactNode } from "react";
import { watchErrors } from "@/lib/errors";
import { OfflineProvider } from "./offline";
import { PracticeProvider } from "./practice";
import { RecordsProvider } from "./records";
import { StudyProvider } from "./study";
import { WordsProvider } from "./words/words-context";

/** 못 올린 기록과 받아 둔 음원을 저장 공간이 모자랄 때 브라우저가 마음대로 지우지 않게 한다. */
function Keeper() {
  useEffect(() => {
    void navigator.storage?.persist?.().catch(() => undefined);
    return watchErrors();
  }, []);
  return null;
}

/** 로그인한 화면은 모두 이것으로 감싼다. 어느 화면으로 열어도 단어, 기록, 추천, 오프라인이 함께 준비된다. */
export function DeviceProvider({ account, children }: { account: string; children: ReactNode }) {
  return (
    <RecordsProvider account={account}>
      <Keeper />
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
