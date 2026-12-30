// 이 기기에 저장한 것(단어, 실전 문제와 화면)을 지금 로그인한 계정에 맞춘다.
import type { Settings } from "@/lib/settings/rules";
import { openDeviceWords, type KeptClip, type KeptJapanese, type KeptListening, type KeptQuestions, type KeptSounds, type KeptWords } from "@/lib/words/device-words";
import { deletePages, withPagesLock } from "./pages";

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

export async function loadKeptQuestions(account: string): Promise<KeptQuestions | null> {
  await claimDevice(account);
  return deviceWords.loadQuestions(account);
}

export async function keepQuestions(account: string, questions: KeptQuestions): Promise<void> {
  await claimDevice(account);
  await deviceWords.saveQuestions(account, questions);
}

export async function loadKeptJapanese(account: string): Promise<KeptJapanese | null> {
  await claimDevice(account);
  return deviceWords.loadJapanese(account);
}

export async function keepJapanese(account: string, japanese: KeptJapanese): Promise<void> {
  await claimDevice(account);
  await deviceWords.saveJapanese(account, japanese);
}

/** 듣기의 글과 음원. 계정을 확인한 뒤에만 읽고 쓴다. */
export const listeningDevice = {
  async load(account: string): Promise<KeptListening | null> {
    await claimDevice(account);
    return deviceWords.loadListening(account);
  },
  async keep(account: string, listening: KeptListening): Promise<void> {
    await claimDevice(account);
    await deviceWords.saveListening(account, listening);
  },
  async loadAudio(account: string, id: string): Promise<Blob | null> {
    await claimDevice(account);
    return deviceWords.loadAudio(account, id);
  },
  async keepAudio(account: string, id: string, audio: Blob): Promise<void> {
    await claimDevice(account);
    await deviceWords.saveAudio(account, id, audio);
  },
  async loadClip(account: string, key: string): Promise<KeptClip | null> {
    await claimDevice(account);
    return deviceWords.loadClip(account, key);
  },
  async keepClip(account: string, key: string, clip: KeptClip): Promise<void> {
    await claimDevice(account);
    await deviceWords.saveClip(account, key, clip);
  },
  async keptAudio(account: string): Promise<KeptSounds> {
    await claimDevice(account);
    return deviceWords.keptAudio(account);
  },
};

/** 로그아웃한 뒤에 부른다. 단어와 설정, 실전 문제, 로그인 뒤의 화면을 지운다. 하나가 실패해도 나머지는 지운다. */
export async function forgetDevice(): Promise<void> {
  const results = await Promise.allSettled([
    deviceWords.forget(),
    "caches" in window ? withPagesLock(() => deletePages()) : undefined,
  ]);
  if (results.some(({ status }) => status === "rejected")) {
    throw new Error("기기에 저장한 것을 지우지 못했다");
  }
}

/** 개발 모드에서는 서비스 워커를 끈다. 같은 주소에서 빌드한 앱을 켠 적이 있으면 남아 있다. */
export async function removeWorker(): Promise<void> {
  const registrations = await navigator.serviceWorker.getRegistrations();
  if (registrations.length === 0) return;
  await Promise.all(registrations.map((each) => each.unregister()));
  await Promise.all((await caches.keys()).map((name) => caches.delete(name)));
}
