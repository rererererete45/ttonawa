"use client";

import { useSerwist } from "@serwist/turbopack/react";
import {
  createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode,
} from "react";
import { claimDevice, removeWorker } from "@/lib/offline/browser";
import { isGuarded } from "@/lib/back-gate";
import { isQuizOpen, prepareFiles, retrySwitch, type FilesState } from "@/lib/offline/update";
import { useRecords } from "./records";
import { WORKER_ENABLED } from "./service-worker";
import { SignInLink } from "./words/load-status";
import { useWords } from "./words/words-context";

/** 앱으로 돌아왔을 때 이만큼 지났으면 새 버전이 있는지 본다. 휴대폰은 앱을 닫지 않고 며칠씩 쓰기도 한다. */
const RECHECK_MS = 5 * 60_000;
/** 이만큼 떠나 있다 돌아오면 보던 것을 잠시 놓은 것으로 보고, 받아 둔 새 버전으로 바로 바꾼다. */
const AWAY_MS = 30_000;
/** 새 버전으로 바꾸기를 미뤘으면 이만큼마다 시험이 끝났는지 본다. */
const SWITCH_RETRY_MS = 5_000;

type Files = FilesState | "preparing" | "unsupported";
const OfflineContext = createContext<{ files: Files; prepare: () => void }>({
  files: "preparing",
  prepare: () => undefined,
});

/** 화면이 열리면 다른 화면까지 기기에 저장해, 인터넷이 끊겨도 앱이 열리게 한다. */
export function OfflineProvider({ account, children }: { account: string; children: ReactNode }) {
  const { serwist } = useSerwist();
  const [files, setFiles] = useState<Files>("preparing");
  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null>(null);
  /** 마지막에 시작한 확인의 결과만 쓴다. */
  const turn = useRef(0);

  const checkedAt = useRef(0);

  const prepare = useCallback(async () => {
    const mine = ++turn.current;
    checkedAt.current = Date.now();
    const show = (next: Files) => {
      if (mine === turn.current) setFiles(next);
    };
    if (!("serviceWorker" in navigator)) return show("unsupported");
    if (!WORKER_ENABLED) return removeWorker();
    show("preparing");
    try {
      await claimDevice(account);
      // 이미 등록했으면 새 버전은 prepareFiles에서 한 번만 확인한다.
      const known = await navigator.serviceWorker.getRegistration();
      const registered = known?.active ? known : await serwist?.register();
      if (!registered) return show("failed");
      setRegistration(registered);
      show(await prepareFiles(registered, process.env.APP_VERSION));
    } catch {
      show("failed");
    }
  }, [account, serwist]);

  useEffect(() => {
    const timer = setTimeout(prepare, 0);
    const again = () => void prepare();
    window.addEventListener("online", again);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("online", again);
    };
  }, [prepare]);

  // 새 버전을 받아 두었으면 그 버전까지 준비됐는지 다시 본다.
  useEffect(() => {
    if (!registration) return;
    const watch = () => {
      const worker = registration.installing;
      let installed = false;
      worker?.addEventListener("statechange", () => {
        if (worker.state === "installed") {
          installed = true;
          if (registration.active) void prepare();
        } else if (worker.state === "redundant" && !installed) {
          // 여기서 다시 준비하면 실패할 때마다 끝없이 받는다. 사용자가 누르거나 다시 연결되면 받는다.
          setFiles((now) => (now === "ready" || now === "newer" ? "update_failed" : now));
        }
      });
    };
    const switched = () => void prepare();
    watch();
    registration.addEventListener("updatefound", watch);
    // 다른 창이나 서비스 워커가 새 버전으로 바꿨다. 화면은 그대로 두고 준비됐는지만 다시 본다.
    navigator.serviceWorker.addEventListener("controllerchange", switched);
    return () => {
      registration.removeEventListener("updatefound", watch);
      navigator.serviceWorker.removeEventListener("controllerchange", switched);
    };
  }, [registration, prepare]);

  // 떠났다 돌아오면 새 버전을 확인한다. 이미 받아 두었으면 그때 바꾼다. 푸는 중이거나 적던 것이 있으면 두고,
  // 오늘 화면과 설정의 안내를 눌러 바꾸게 한다.
  useEffect(() => {
    let leftAt = Infinity;
    const onVisibility = () => {
      const now = Date.now();
      if (document.visibilityState === "hidden") {
        leftAt = now;
        return;
      }
      if (files === "newer" && now - leftAt >= AWAY_MS && !isGuarded()) {
        void isQuizOpen().then((open) => (open ? undefined : window.location.reload()));
      } else if (files !== "preparing" && now - checkedAt.current >= RECHECK_MS) void prepare();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [files, prepare]);

  useEffect(() => {
    if (!registration || files !== "held") return;
    const retry = () =>
      void retrySwitch(registration).then((done) => (done ? prepare() : undefined), () => undefined);
    const timer = setInterval(retry, SWITCH_RETRY_MS);
    document.addEventListener("visibilitychange", retry);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", retry);
    };
  }, [registration, files, prepare]);

  return <OfflineContext value={{ files, prepare }}>{children}</OfflineContext>;
}

const number = new Intl.NumberFormat("ko-KR");

/** 저장한 화면으로 열었는데 그사이 새 버전을 다 받았다. 보던 것이 사라지지 않게 누를 때만 바꾼다. */
export function NewVersion() {
  const { files } = useContext(OfflineContext);
  if (files !== "newer") return null;
  return (
    <div className="records">
      <p role="status">새 버전을 받았어요.</p>
      <button type="button" onClick={() => window.location.reload()}>
        바꾸기
      </button>
    </div>
  );
}

/**
 * 인터넷 없이 쓸 준비가 됐는지. 화면 파일, 단어, 기록이 모두 기기에 있을 때만 준비됐다고 한다.
 * onlyProblem이면 할 일이 있을 때만 알린다.
 */
export function OfflineStatus({ onlyProblem = false }: { onlyProblem?: boolean }) {
  const { files, prepare } = useContext(OfflineContext);
  const { kept, problem, offline, loading, refresh } = useWords();
  const { hasRead, storageBroken } = useRecords().records;
  if (!WORKER_ENABLED) return null;

  if ((files === "ready" || files === "newer") && typeof kept === "number" && hasRead && !storageBroken) {
    if (onlyProblem) return problem?.kind === "signed_out" ? <SignedOut /> : null;
    return (
      <div className="records" data-calm="true" data-offline="ready">
        <p role="status">
          <b>오프라인 준비됨</b> · 단어 {number.format(kept)}개를 이 기기에 저장했어요.
        </p>
        {problem?.kind === "signed_out" && <SignedOut />}
      </div>
    );
  }

  const retry = () => {
    prepare();
    void refresh();
  };
  let text = "오프라인에서 쓸 준비를 하고 있어요…";
  let canRetry = false;
  if (problem?.kind === "signed_out") return <SignedOut />;
  if (files === "unsupported") text = "이 브라우저에서는 오프라인으로 쓸 수 없어요.";
  else if (offline && files === "update_failed") text = "새 버전을 아직 받지 못했어요. 인터넷에 연결되면 받아요.";
  else if (offline) text = "아직 오프라인 준비가 안 됐어요. 인터넷에 연결되면 준비해요.";
  else if (kept === "failed" || storageBroken) {
    text = "이 기기에 저장하지 못했어요. 남은 저장 공간을 확인해 주세요.";
    canRetry = true;
  } else if (files === "failed" || problem) {
    text = "오프라인 준비를 마치지 못했어요.";
    canRetry = true;
  } else if (files === "update_failed") {
    text = "새 버전을 받지 못했어요. 지금 인터넷이 끊기면 예전 화면이 열려요.";
    canRetry = true;
  } else if (files === "held") text = "새 버전을 받았어요. 다른 창에 열린 시험을 닫으면 바뀌어요.";
  if (onlyProblem && !canRetry) return null;
  return (
    <div className="records" data-calm={!canRetry} data-offline="waiting">
      <p role="status">{text}</p>
      {canRetry && (
        <button type="button" disabled={loading} onClick={retry}>
          {files === "update_failed" ? "다시 받기" : "다시 준비하기"}
        </button>
      )}
    </div>
  );
}

function SignedOut() {
  return (
    <div className="records" data-offline="signed_out">
      <p role="status">로그인이 만료됐어요. 다시 로그인하면 새 단어와 기록을 받아요.</p>
      <SignInLink />
    </div>
  );
}
