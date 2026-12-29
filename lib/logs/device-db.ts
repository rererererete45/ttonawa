// 기기 안의 저장소(IndexedDB). 여러 탭이 함께 쓰므로 여기 있는 것이 기준이다.
import { openDB, type DBSchema, type IDBPDatabase, type IDBPTransaction } from "idb";
import type { Cursor } from "./client";
import type { LogEntry } from "./rules";

/** 보내는 중이거나, 보냈는데 결과를 모르는 묶음. until 전에는 다시 보내지 않는다. */
export interface Sending {
  ids: string[];
  until: number;
}

/** 시트에 있는 기록 */
export interface KnownLog {
  entry: LogEntry;
  /** 시트에서 읽었는가. 올린 것만 확인됐고 아직 읽지 않았으면 false */
  seen: boolean;
}

export interface DeviceState {
  outbox: LogEntry[];
  /** 다른 계정으로 푼, 아직 못 올린 기록의 수 */
  others: number;
  known: KnownLog[];
  cursor: Cursor | null;
  sending: Sending | null;
}

/** 시트에서 읽은 결과. clear면 전에 읽은 것을 버리고 새로 채운다. */
export interface Pulled {
  clear: boolean;
  entries: LogEntry[];
  cursor: Cursor;
}

export interface DeviceDb {
  load: (account: string) => Promise<DeviceState>;
  add: (account: string, entries: readonly LogEntry[]) => Promise<void>;
  /** 읽은 기록을 넣고, 그 가운데 못 올린 것으로 남아 있던 것을 지운다. */
  applyPull: (pulled: Pulled) => Promise<void>;
  /** 올라간 것이 확인된 기록을 옮긴다. */
  settle: (entries: readonly LogEntry[]) => Promise<void>;
  setSending: (account: string, sending: Sending | null) => Promise<void>;
  /** 시트에서 읽어 둔 것만 지운다. 못 올린 기록은 남긴다. */
  forget: () => Promise<void>;
}

interface Schema extends DBSchema {
  outbox: { key: string; value: { account: string; entry: LogEntry } };
  known: { key: string; value: KnownLog };
  meta: { key: string; value: unknown };
}

type Names = ("outbox" | "known" | "meta")[];
const STORES: Names = ["outbox", "known", "meta"];
type Transaction = IDBPTransaction<Schema, Names, "readwrite">;

const storesOf = (tx: Transaction) => ({
  outbox: tx.objectStore("outbox"),
  known: tx.objectStore("known"),
  meta: tx.objectStore("meta"),
});
type Stores = ReturnType<typeof storesOf>;

export function openDeviceDb(name = "ttonawa"): DeviceDb {
  let opening: Promise<IDBPDatabase<Schema>> | null = null;

  function open(): Promise<IDBPDatabase<Schema>> {
    opening ??= openDB<Schema>(name, 1, {
      upgrade(db) {
        db.createObjectStore("outbox", { keyPath: "entry.log_id" });
        db.createObjectStore("known", { keyPath: "entry.log_id" });
        db.createObjectStore("meta");
      },
      // 새 버전의 앱이 다른 탭에서 열리면 비켜 준다.
      blocking: () => close(),
      terminated: () => (opening = null),
    });
    return opening;
  }
  function close() {
    void opening?.then((db) => db.close()).catch(() => undefined);
    opening = null;
  }

  /** 브라우저가 연결을 끊었을 수 있으므로 실패하면 새로 열어 한 번 더 한다. 모든 작업은 두 번 해도 같다. */
  async function attempt<T>(run: (db: IDBPDatabase<Schema>) => Promise<T>): Promise<T> {
    try {
      return await run(await open());
    } catch {
      close();
      return run(await open());
    }
  }

  /** 전부 쓰거나 하나도 쓰지 않는다. 디스크에 쓴 뒤에 끝났다고 알린다. */
  const write = (run: (stores: Stores) => Promise<unknown>[]) =>
    attempt(async (db) => {
      const tx = db.transaction(STORES, "readwrite", { durability: "strict" });
      await Promise.all([...run(storesOf(tx)), tx.done]);
    });

  return {
    load: (account) =>
      attempt(async (db) => {
        const tx = db.transaction(STORES, "readwrite");
        const { outbox, known, meta } = storesOf(tx);
        // 다른 계정으로 읽어 둔 기록은 섞지 않는다.
        if ((await meta.get("account")) !== account) {
          await Promise.all([known.clear(), meta.delete("cursor"), meta.put(account, "account")]);
        }
        const [waiting, rows, cursor, sending] = await Promise.all([
          outbox.getAll(),
          known.getAll(),
          meta.get("cursor"),
          meta.get(`sending ${account}`),
        ]);
        await tx.done;
        const mine = waiting.filter((each) => each.account === account);
        return {
          outbox: mine.map(({ entry }) => entry),
          others: waiting.length - mine.length,
          known: rows,
          cursor: (cursor as Cursor | undefined) ?? null,
          sending: (sending as Sending | undefined) ?? null,
        };
      }),
    add: (account, entries) =>
      write(({ outbox }) => entries.map((entry) => outbox.put({ account, entry }))),
    applyPull: ({ clear, entries, cursor }) =>
      write(({ outbox, known, meta }) => [
        ...(clear ? [known.clear()] : []),
        ...entries.map((entry) => known.put({ entry, seen: true })),
        ...entries.map(({ log_id }) => outbox.delete(log_id)),
        meta.put(cursor, "cursor"),
      ]),
    settle: (entries) =>
      write(({ outbox, known }) => [
        ...entries.map((entry) => known.put({ entry, seen: false })),
        ...entries.map(({ log_id }) => outbox.delete(log_id)),
      ]),
    setSending: (account, sending) =>
      write(({ meta }) => [
        sending ? meta.put(sending, `sending ${account}`) : meta.delete(`sending ${account}`),
      ]),
    forget: () => write(({ known, meta }) => [known.clear(), meta.delete("cursor")]),
  };
}
