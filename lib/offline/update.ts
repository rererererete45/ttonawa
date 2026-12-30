// 오프라인 준비를 확인하고, 다 받은 새 버전으로 바꾼다.
import {
  PREPARE, QUIZ_LOCK, SWITCH, type PrepareReply, type SwitchReply,
} from "./pages";

/** 서비스 워커가 화면을 모두 받을 수 있는 시간 */
const PREPARE_TIMEOUT_MS = 40_000;
const CHECK_TIMEOUT_MS = 15_000;
const SWITCH_TIMEOUT_MS = 10_000;
/** 예전 서비스 워커가 하던 일이 있으면 Chrome은 30초쯤 뒤에 바꾼다. */
const ACTIVATE_TIMEOUT_MS = 60_000;

/**
 * ready: 인터넷 없이 최신 화면이 열린다.
 * newer: ready인데, 지금 열린 화면은 그보다 예전 것이다. 새로 열면 바뀐다.
 * held: 새 버전을 다 받았지만 시험을 푸는 창이 있어 바꾸지 않았다. 예전 화면은 열린다.
 * update_failed: 새 버전을 받지 못했다. 예전 화면은 열린다.
 * failed: 인터넷 없이 열 수 있는 화면이 없다.
 */
export type FilesState = "ready" | "newer" | "held" | "update_failed" | "failed";

/** 서버의 것과 같다고 확인한 서비스 워커. 이 화면을 연 뒤에 바뀐 더 새로운 버전도 들어 있다. */
const latest = new WeakSet<ServiceWorker>();

/** 화면과 파일을 모두 저장했는지 서비스 워커에 묻는다. 새 버전이 있으면 다 받아서 바꾼다. */
export async function prepareFiles(
  registration: ServiceWorkerRegistration,
  pageVersion: string | undefined,
): Promise<FilesState> {
  if (!registration.active) await settled(registration.installing ?? registration.waiting);
  const checked = await within(CHECK_TIMEOUT_MS, registration.update().then(() => true), false);

  let update: "none" | "held" | "failed" = "none";
  for (let worker = registration.installing; worker; worker = registration.installing) {
    await settled(worker, ["installed"]);
    update = worker.state === "redundant" ? "failed" : "none";
    if (registration.installing === worker) break;
  }
  const { waiting } = registration;
  if (waiting) update = await switchTo(waiting);

  const { active } = registration;
  await settled(active);
  const now = await ask<PrepareReply>(active, PREPARE, PREPARE_TIMEOUT_MS);
  if (!active || !now?.ready) return "failed";
  if (update === "held") return "held";
  // 버전을 알려 주지 않으면 이 화면보다 예전 것이다.
  if (update === "failed" || !now.version) return "update_failed";
  if (checked) latest.add(active);
  if (now.version === pageVersion) return "ready";
  return latest.has(active) ? "newer" : "update_failed";
}

/** 이 창이나 다른 창에서 문제를 풀고 있는가 */
export async function isQuizOpen(): Promise<boolean> {
  const { held = [] } = await navigator.locks.query();
  return held.some(({ name }) => name === QUIZ_LOCK);
}

/** 시험이 끝나 바꿀 수 있게 됐는지 다시 본다. 더 기다려야 하면 거짓 */
export async function retrySwitch({ waiting }: ServiceWorkerRegistration): Promise<boolean> {
  if (!waiting) return true;
  // 푸는 동안에는 서비스 워커를 깨우지 않는다.
  if (await isQuizOpen()) return false;
  return (await switchTo(waiting)) !== "held";
}

/** 화면과 파일이 모두 있을 때만 바꾼다. 화면은 새로 고치지 않는다. */
async function switchTo(waiting: ServiceWorker): Promise<"none" | "held" | "failed"> {
  const next = await ask<PrepareReply>(waiting, PREPARE, PREPARE_TIMEOUT_MS);
  if (!is(waiting, "installed")) {
    // 묻는 사이에 스스로 바꿨거나 더 새로운 버전으로 갈렸다.
    await settled(waiting);
    return is(waiting, "activated") ? "none" : "failed";
  }
  if (!next?.ready || !next.version) return "failed";
  const reply = await ask<SwitchReply>(waiting, SWITCH, SWITCH_TIMEOUT_MS);
  if (!reply?.switched) return "held";
  await within(ACTIVATE_TIMEOUT_MS, settled(waiting), undefined);
  return is(waiting, "activated") ? "none" : "failed";
}

const is = ({ state }: ServiceWorker, expected: ServiceWorkerState) => state === expected;

function settled(worker: ServiceWorker | null, also: ServiceWorkerState[] = []): Promise<void> {
  return new Promise((resolve) => {
    const check = () => {
      if (!worker || ["activated", "redundant", ...also].includes(worker.state)) resolve();
    };
    worker?.addEventListener("statechange", check);
    check();
  });
}

/** 정한 시간 안에 끝나지 않거나 실패하면 other */
function within<T>(ms: number, work: Promise<T>, other: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(other), ms);
    work.catch(() => other).then((value) => {
      clearTimeout(timer);
      resolve(value);
    });
  });
}

/** 답이 없으면 null */
async function ask<T>(worker: ServiceWorker | null, message: string, ms: number): Promise<T | null> {
  if (!worker || worker.state === "redundant") return null;
  const { port1, port2 } = new MessageChannel();
  const reply = new Promise<T | null>((resolve) => {
    port1.onmessage = ({ data }: MessageEvent<T>) => resolve(data);
    // 다른 창이 새 버전으로 바꾸면 이 서비스 워커는 답하지 못한다.
    worker.addEventListener("statechange", () => {
      if (worker.state === "redundant") resolve(null);
    });
  });
  worker.postMessage(message, [port2]);
  return within(ms, reply, null).finally(() => port1.close());
}
