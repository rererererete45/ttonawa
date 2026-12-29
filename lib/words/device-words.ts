// 기기에 저장한 단어와 설정(IndexedDB).
// 기록을 둔 저장소(lib/logs/device-db.ts)와 이름을 나눠, 그쪽의 버전을 올리지 않는다.
// 버전을 올리면 이미 열려 있던 예전 화면이 답을 기기에 저장하지 못한다.
import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { QuestionsResponse } from "@/lib/practice/rules";
import { DEFAULT_SETTINGS, isSettings, type Settings } from "@/lib/settings/rules";
import type { WordsResponse } from "./rules";

/** etag가 null이면 앱에서 고친 내용이 섞여 있어 다음에 새로 받는다. */
export type KeptWords = WordsResponse & { etag: string | null };
/** 실전 문제. 서버에서 받은 그대로다. */
export type KeptQuestions = QuestionsResponse & { etag: string };

export interface DeviceWords {
  /** 이 기기를 이 계정의 것으로 한다. 앞 계정의 단어와 설정은 지운다. 계정이 바뀌었는지 돌려준다. */
  claim: (account: string) => Promise<boolean>;
  load: (account: string) => Promise<KeptWords | null>;
  /** 저장하고 기기에 있는 단어 수를 돌려준다. 그사이 로그아웃했거나 계정이 바뀌었으면 null */
  save: (account: string, words: KeptWords) => Promise<number | null>;
  loadSettings: (account: string) => Promise<Settings | null>;
  /** 그사이 로그아웃했거나 계정이 바뀌었으면 저장하지 않는다. */
  saveSettings: (account: string, settings: Settings) => Promise<void>;
  loadQuestions: (account: string) => Promise<KeptQuestions | null>;
  saveQuestions: (account: string, questions: KeptQuestions) => Promise<void>;
  /** 로그아웃할 때 모두 지운다. 다시 로그인하기 전에는 늦게 온 단어도 저장하지 않는다. */
  forget: () => Promise<void>;
}

/** 설정이나 실전 문제를 모르는 예전 버전의 화면이 계정을 바꿀 수 있어, 누구의 것인지 함께 적는다. */
interface KeptSettings {
  account: string;
  settings: Settings;
}
interface OwnedQuestions {
  account: string;
  questions: KeptQuestions;
}

interface Schema extends DBSchema {
  kept: {
    key: "owner" | "words" | "settings" | "questions";
    value: string | KeptWords | KeptSettings | OwnedQuestions;
  };
}

export function openDeviceWords(name = "ttonawa.words"): DeviceWords {
  let opening: Promise<IDBPDatabase<Schema>> | null = null;

  function close() {
    void opening?.then((db) => db.close()).catch(() => undefined);
    opening = null;
  }
  function open(): Promise<IDBPDatabase<Schema>> {
    opening ??= openDB<Schema>(name, 1, {
      upgrade: (db) => void db.createObjectStore("kept"),
      blocking: close,
      terminated: () => (opening = null),
    });
    return opening;
  }

  /** 브라우저가 연결을 끊었을 수 있으므로 실패하면 새로 열어 한 번 더 한다. */
  async function attempt<T>(run: (db: IDBPDatabase<Schema>) => Promise<T>): Promise<T> {
    try {
      return await run(await open());
    } catch {
      close();
      return run(await open());
    }
  }

  return {
    claim: (account) =>
      attempt(async (db) => {
        const tx = db.transaction("kept", "readwrite");
        const changed = (await tx.store.get("owner")) !== account;
        if (changed) {
          await Promise.all([
            tx.store.delete("words"), tx.store.delete("settings"), tx.store.delete("questions"),
            tx.store.put(account, "owner"),
          ]);
        }
        await tx.done;
        return changed;
      }),
    load: (account) =>
      attempt(async (db) => {
        const tx = db.transaction("kept");
        const [owner, words] = await Promise.all([tx.store.get("owner"), tx.store.get("words")]);
        return owner === account ? ((words as KeptWords | undefined) ?? null) : null;
      }),
    save: (account, words) =>
      attempt(async (db) => {
        const tx = db.transaction("kept", "readwrite", { durability: "strict" });
        const mine = (await tx.store.get("owner")) === account;
        if (mine) await tx.store.put(words, "words");
        await tx.done;
        return mine ? words.words.length : null;
      }),
    loadSettings: (account) =>
      attempt(async (db) => {
        const kept = (await db.get("kept", "settings")) as KeptSettings | undefined;
        // 예전 버전이 저장한 설정에 없는 칸은 기본값으로 채운다.
        const settings = { ...DEFAULT_SETTINGS, ...kept?.settings };
        return kept?.account === account && isSettings(settings) ? settings : null;
      }),
    saveSettings: (account, settings) =>
      attempt(async (db) => {
        const tx = db.transaction("kept", "readwrite");
        if ((await tx.store.get("owner")) === account) await tx.store.put({ account, settings }, "settings");
        await tx.done;
      }),
    loadQuestions: (account) =>
      attempt(async (db) => {
        const kept = (await db.get("kept", "questions")) as OwnedQuestions | undefined;
        return kept?.account === account ? kept.questions : null;
      }),
    saveQuestions: (account, questions) =>
      attempt(async (db) => {
        const tx = db.transaction("kept", "readwrite");
        if ((await tx.store.get("owner")) === account) await tx.store.put({ account, questions }, "questions");
        await tx.done;
      }),
    forget: () => attempt((db) => db.clear("kept")),
  };
}
