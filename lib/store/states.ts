import "server-only";
import type { StateRow } from "@/lib/study/states";
import { TAB_COLUMNS } from "./schema";
import type { SheetsClient } from "./sheets/client";

const TAB = "states";

/** 머리글 아래를 넘긴 행으로 통째로 바꾼다. 남은 예전 행은 같은 요청에서 비운다. */
export const replaceStates = (client: SheetsClient, rows: readonly StateRow[]): Promise<void> =>
  client.replaceRows(TAB, TAB_COLUMNS[TAB], rows.map((row) => TAB_COLUMNS[TAB].map((name) => row[name])));
