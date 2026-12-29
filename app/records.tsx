"use client";

import {
  createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode,
} from "react";
import { openRecorder } from "@/lib/logs/browser";
import { EMPTY_RECORDS, type Recorder, type Records } from "@/lib/logs/recorder";
import { SignInLink } from "./words/load-status";

const RecorderContext = createContext<Recorder | null>(null);

/** 화면이 열리면 다른 기기의 기록을 읽고, 이 기기에 남아 있던 기록을 올린다. */
export function RecordsProvider({ account, children }: { account: string; children: ReactNode }) {
  const [recorder, setRecorder] = useState<Recorder | null>(null);
  useEffect(() => {
    // 기기 저장소는 화면이 열린 뒤에만 쓸 수 있다.
    const timer = setTimeout(() => setRecorder(openRecorder(account)), 0);
    return () => clearTimeout(timer);
  }, [account]);
  return <RecorderContext value={recorder}>{children}</RecorderContext>;
}

const nothing = () => () => undefined;
const empty = () => EMPTY_RECORDS;

export function useRecords(): { records: Records; recorder: Recorder | null } {
  const recorder = useContext(RecorderContext);
  const records = useSyncExternalStore(
    recorder?.subscribe ?? nothing,
    recorder?.snapshot ?? empty,
    empty,
  );
  return { records, recorder };
}

function detailOf({ pending, hasRead, sync }: Records): string | null {
  switch (sync.kind) {
    case "sending": return "올리는 중이에요.";
    case "checking": return "올라갔는지 확인하는 중이에요.";
    case "offline":
      return pending > 0
        ? "인터넷이 끊겨 이 기기에 두었어요. 연결되면 올려요."
        : "인터넷이 끊겼어요. 푼 답은 이 기기에 두었다가 연결되면 올려요.";
    case "signed_out": return "로그인이 만료됐어요. 기록은 이 기기에 있고, 다시 로그인하면 올라가요.";
    case "other_account": return "다른 계정으로 로그인돼 있어 올리지 않았어요. 화면을 새로 고쳐 주세요.";
    case "failed": return `${sync.message} 잠시 뒤 다시 올려요.`;
    case "reading": return hasRead ? null : "기록을 읽는 중이에요.";
    case "idle": return pending > 0 ? "20문제마다, 시험이 끝날 때 올려요." : null;
  }
}

/**
 * 못 올린 기록의 수와 까닭. 기기에 저장하지 못한 것은 숨기지 않고 알린다.
 * brief면 버튼과 풀이를 줄이고, onlyLeft면 남은 것이 있을 때만 보인다.
 */
export function RecordStatus({ brief = false, onlyLeft = false }: { brief?: boolean; onlyLeft?: boolean }) {
  const { records, recorder } = useRecords();
  const { ready, pending, unwritten, rejected, others, storageBroken, sync } = records;
  if (!ready || !recorder) return brief || onlyLeft ? null : <div className="records" data-calm="true" />;
  const detail = detailOf(records);
  const calm = pending === 0 && ["idle", "reading"].includes(sync.kind);
  const canPush = pending > rejected && ["idle", "failed"].includes(sync.kind);
  const quiet = onlyLeft && pending === 0;
  return (
    <div className="records" data-sync={sync.kind} data-calm={calm}>
      {!quiet && (
        <p role={brief ? undefined : "status"}>
          <b>{pending > 0 ? `못 올린 기록 ${pending}개` : "못 올린 기록 없음"}</b>
          {!(brief && sync.kind === "idle") && detail && <span> · {detail}</span>}
        </p>
      )}
      {!quiet && sync.kind === "signed_out" && <SignInLink newTab />}
      {!brief && canPush && (
        <button type="button" onClick={() => void recorder.sync()}>
          지금 올리기
        </button>
      )}
      {storageBroken && (
        <p role="alert" className="records-alert">
          {unwritten > 0
            ? `답 ${unwritten}개를 이 기기에 저장하지 못했어요. 올라갈 때까지 이 창을 닫지 마세요.`
            : "이 기기에 기록을 저장하지 못하고 있어요. 남은 저장 공간을 확인해 주세요."}
        </p>
      )}
      {rejected > 0 && (
        <p>{rejected}개는 값이 맞지 않아 올리지 못했어요. 앱을 새로 열면 다시 올려 봐요.</p>
      )}
      {!brief && others > 0 && (
        <p>다른 계정으로 푼 기록 {others}개가 이 기기에 있어요. 그 계정으로 로그인하면 올라가요.</p>
      )}
    </div>
  );
}
