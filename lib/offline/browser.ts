// 이 기기에 저장한 것(단어와 화면)을 지금 로그인한 계정에 맞춘다.
import type { Settings } from "@/lib/settings/rules";
import { openDeviceWords, type KeptWords } from "@/lib/words/device-words";
import { deletePages, hasEveryPage, PREPARE, withPagesLock, type PrepareReply } from "./pages";

/** 서비스 워커가 화면을 모두 받을 수 있는 시간 */
const PREPARE_TIMEOUT_MS = 40_000;

const deviceWords = openDeviceWords();
let claimed: { account: string; done: Promise<void> } | null = null;

/** 화면을 연 뒤 한 번만 한다. 단어나 화면을 저장하기 전에 기다린다. */
export function claimDevice(account: string): Promise<void> {
  if (claimed?.account !== account) {
    const done = (async () => {
      // 저장소를 읽지 못하면 누구의 화면인지 알 수 없으므로 지운다.
      const changed = await deviceWords.claim(account).catch(() => true);
      if (changed && "caches" in window) await withPagesLock(() => deletePages());
    })();
    claimed = { account, done: done.catch(() => undefined) };
  }
  return claimed!.done;
}

/** 저장소가 고장 나면 없는 것으로 보고 서버에서 받는다. */
export async function loadKeptWords(account: string): Promise<KeptWords | null> {
  await claimDevice(account);
  return deviceWords.load(account).catch(() => null);
}

/** 기기에 저장된 단어 수. 저장하지 못했으면 null */
export async function keepWords(account: string, words: KeptWords): Promise<number | null> {
  await claimDevice(account);
  return deviceWords.save(account, words).catch(() => null);
}

export async function loadKeptSettings(account: string): Promise<Settings | null> {
  await claimDevice(account);
  return deviceWords.loadSettings(account);
}

export async function keepSettings(account: string, settings: Settings): Promise<void> {
  await claimDevice(account);
  await deviceWords.saveSettings(account, settings);
}

/** 로그아웃한 뒤에 부른다. 단어와 설정, 로그인 뒤의 화면을 지운다. 하나가 실패해도 나머지는 지운다. */
export async function forgetDevice(): Promise<void> {
  const results = await Promise.allSettled([
    deviceWords.forget(),
    "caches" in window ? withPagesLock(() => deletePages()) : undefined,
  ]);
  if (results.some(({ status }) => status === "rejected")) {
    throw new Error("기기에 저장한 것을 지우지 못했다");
  }
}

/** reopen이면 새 버전만 준비됐다. 앱을 모두 닫았다가 열면 쓸 수 있다. */
export type FilesState = "ready" | "reopen" | "failed";

/** 화면과 파일을 모두 저장했는지 서비스 워커에 묻는다. 빠진 것이 있으면 받게 한다. */
export async function prepareFiles(registration: ServiceWorkerRegistration): Promise<FilesState> {
  if (!registration.active) await settled(registration.installing ?? registration.waiting);
  let now = await ask(registration.active);
  if (now === "old") {
    // 이 화면보다 예전 버전이 돌고 있다. 새 버전을 다 받을 때까지 기다린다.
    await registration.update().catch(() => undefined);
    await settled(registration.installing, ["installed"]);
    now = await ask(registration.active);
  }
  const { waiting } = registration;
  const next = waiting && (await ask(waiting));
  if (!next) return now === "ready" ? "ready" : "failed";
  // 기다리는 새 버전은 다음에 앱을 열 때 쓰인다. 둘 다 돼야 언제 끊겨도 열린다.
  return next === "ready" ? (now === "ready" ? "ready" : "reopen") : "failed";
}

function settled(worker: ServiceWorker | null, also: ServiceWorkerState[] = []): Promise<void> {
  return new Promise((resolve) => {
    const check = () => {
      if (!worker || ["activated", "redundant", ...also].includes(worker.state)) resolve();
    };
    worker?.addEventListener("statechange", check);
    check();
  });
}

/** old면 이 화면이 아는 화면을 모두 저장하지는 않는 예전 버전이다. */
type Answer = "ready" | "old" | "failed";

function ask(worker: ServiceWorker | null): Promise<Answer> {
  if (!worker) return Promise.resolve("failed");
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    const finish = (answer: Answer) => {
      clearTimeout(timer);
      port1.close();
      resolve(answer);
    };
    const timer = setTimeout(() => finish("failed"), PREPARE_TIMEOUT_MS);
    port1.onmessage = ({ data }: MessageEvent<PrepareReply>) =>
      finish(!hasEveryPage(data) ? "old" : data.ready ? "ready" : "failed");
    worker.postMessage(PREPARE, [port2]);
  });
}

/** 개발 모드에서는 서비스 워커를 끈다. 같은 주소에서 빌드한 앱을 켠 적이 있으면 남아 있다. */
export async function removeWorker(): Promise<void> {
  const registrations = await navigator.serviceWorker.getRegistrations();
  if (registrations.length === 0) return;
  await Promise.all(registrations.map((each) => each.unregister()));
  await Promise.all((await caches.keys()).map((name) => caches.delete(name)));
}
