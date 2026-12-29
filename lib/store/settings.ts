import "server-only";
import { parseSettings, toSettingRows, type SettingChanges, type Settings } from "@/lib/settings/rules";
import { StoreError } from "./errors";
import { TAB_COLUMNS } from "./schema";
import type { Budget } from "./sheets/retry";
import type { Cell, SheetsClient } from "./sheets/client";

const TAB = "settings";

interface Found {
  row: number;
  value: Cell;
}

/** key마다 처음 나온 행. 시트에 있는 다른 key도 들어 있다. */
async function findRows(client: SheetsClient, budget?: Budget): Promise<Map<string, Found>> {
  const [[header = [], ...rows]] = await client.batchGet([TAB], budget);
  if (TAB_COLUMNS[TAB].some((name, index) => String(header[index] ?? "").trim() !== name)) {
    throw new StoreError(
      "not_initialized",
      "settings 탭의 첫 행이 명세서와 달라요. 머리글을 원래대로 고쳐 주세요.",
    );
  }
  const found = new Map<string, Found>();
  rows.forEach(([key, value], index) => {
    const name = String(key ?? "").trim();
    if (name && !found.has(name)) found.set(name, { row: index + 2, value: value ?? "" });
  });
  return found;
}

export async function loadSettings(client: SheetsClient): Promise<Settings> {
  const rows = await findRows(client);
  return parseSettings(new Map([...rows].map(([key, { value }]) => [key, String(value)])));
}

/** 이 서버 안의 요청을 한 줄로 세운다. 겹쳐 오면 같은 key를 두 번 넣을 수 있다. */
let turn: Promise<unknown> = Promise.resolve();

/** 바꿀 key의 value 칸만 쓴다. 없는 key는 맨 아래에 더하고, 다른 행은 건드리지 않는다. */
export function saveSettings(client: SheetsClient, changes: SettingChanges): Promise<Settings> {
  const budget = client.newBudget();
  const result = turn.then(async () => {
    const wanted = toSettingRows(changes);
    let known = new Map<string, Found>();
    // 보낼 때마다 다시 읽어 행을 찾는다. 그사이 시트가 정렬됐을 수 있다.
    await client.updateRows(TAB, async () => {
      known = await findRows(client, budget);
      return wanted.flatMap(([key, value]) => {
        const row = known.get(key);
        return row && row.value !== value ? [{ row: row.row, values: [key, value] }] : [];
      });
    }, budget);
    await client.append(TAB, wanted.filter(([key]) => !known.has(key)), budget);
    return parseSettings(
      new Map([
        ...[...known].map(([key, { value }]) => [key, String(value)] as const),
        ...wanted.map(([key, value]) => [key, String(value)] as const),
      ]),
    );
  });
  turn = result.catch(() => undefined);
  return result;
}
