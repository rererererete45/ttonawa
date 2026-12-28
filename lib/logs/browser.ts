// Recorder에 브라우저의 기능을 이어 준다.
import { logsApi } from "./client";
import { openDeviceDb } from "./device-db";
import { Recorder } from "./recorder";

const NAME = "ttonawa.logs";
/** 앱으로 돌아왔을 때 이만큼 지났으면 다른 기기의 기록을 다시 읽는다. */
const RECHECK_MS = 15_000;

let opened: { account: string; recorder: Recorder } | null = null;

/** 화면을 옮겨 다녀도 하나만 쓴다. */
export function openRecorder(account: string): Recorder {
  if (opened?.account === account) return opened.recorder;
  const channel = new BroadcastChannel(NAME);
  const recorder = new Recorder({
    account,
    db: openDeviceDb(),
    api: logsApi,
    lock: async (run) => {
      await navigator.locks.request(NAME, run);
    },
    announce: () => channel.postMessage(null),
    now: Date.now,
    online: () => navigator.onLine,
    later: (run, ms) => {
      const timer = setTimeout(run, ms);
      return () => clearTimeout(timer);
    },
  });
  opened = { account, recorder };

  let syncedAt = 0;
  const sync = () => {
    syncedAt = Date.now();
    void recorder.sync();
  };
  const recheck = () => {
    if (document.visibilityState !== "visible") return;
    // 새 탭에서 로그인하고 돌아왔으면 바로 올린다.
    const { kind } = recorder.snapshot().sync;
    if (kind === "signed_out" || Date.now() - syncedAt > RECHECK_MS) sync();
  };
  channel.onmessage = () => void recorder.refresh();
  window.addEventListener("online", sync);
  window.addEventListener("offline", sync);
  window.addEventListener("focus", recheck);
  document.addEventListener("visibilitychange", recheck);
  window.addEventListener("beforeunload", (event) => {
    // 기기에 저장하지 못한 답은 창을 닫으면 사라진다.
    if (recorder.snapshot().unwritten > 0) event.preventDefault();
  });
  // 저장 공간이 모자랄 때 브라우저가 기록을 먼저 지우지 않게 부탁한다. 거절해도 쓸 수는 있다.
  void navigator.storage?.persist?.().catch(() => undefined);
  sync();
  return recorder;
}
