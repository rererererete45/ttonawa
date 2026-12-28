import "server-only";
import { StoreError } from "../errors";
import { TAB_COLUMNS, TAB_NAMES, type TabName } from "../schema";
import type { Cell, SheetsClient, TabGuard } from "./client";

/** 앱은 logs의 행 순서로 새 기록을 찾는다 (명세서 8장). */
export const GUARDS: Partial<Record<TabName, Required<TabGuard>>> = {
  logs: {
    note: "이 탭은 정렬하거나 행을 지우지 마세요. 앱이 행 순서로 새 기록을 찾아요. 골라서 볼 때는 데이터 > 필터 보기를 쓰세요.",
    warning: "답안 기록: 정렬하거나 행을 지우지 마세요",
  },
};

const NOTHING_CHANGED = "시트를 바꾸지 않았습니다.";

const showHeader = (cells: readonly Cell[]): string =>
  cells.length === 0
    ? "(비어 있음)"
    : cells.map((cell) => (cell === "" ? "(빈칸)" : String(cell))).join(", ");

/** 만들기 전에 있는 탭을 모두 검사한다. 하나라도 다르면 아무것도 바꾸지 않는다. */
async function findIssues(
  client: SheetsClient,
  titles: readonly string[],
  existing: readonly TabName[],
  missing: readonly TabName[],
): Promise<string[]> {
  const issues: string[] = [];
  if (existing.length > 0) {
    const headers = await client.batchGet(existing, undefined, { headerOnly: true });
    existing.forEach((name, index) => {
      const expected: readonly Cell[] = TAB_COLUMNS[name];
      const actual = headers[index][0] ?? [];
      if (
        actual.length !== expected.length ||
        actual.some((cell, column) => cell !== expected[column])
      ) {
        issues.push(
          `${name} 탭의 머리글이 명세서와 다릅니다.\n  있어야 할 머리글: ${showHeader(expected)}\n  실제 머리글: ${showHeader(actual)}`,
        );
      }
    });
  }
  // Google은 대소문자만 다른 탭 이름을 같은 이름으로 본다.
  for (const name of missing) {
    const similar = titles.find((title) => title.toLowerCase() === name);
    if (similar) {
      issues.push(`${name} 탭을 만들 수 없습니다. 대소문자만 다른 탭이 있습니다: ${similar}`);
    }
  }
  return issues;
}

async function initialize(
  client: SheetsClient,
  print: (line: string) => void,
): Promise<void> {
  const list = (names: readonly string[]) => names.join(", ") || "없음";
  const { title, tabs } = await client.describe();
  const idOf = new Map(tabs.map((tab) => [tab.title, tab.id]));
  const existing = TAB_NAMES.filter((name) => idOf.has(name));
  const missing = TAB_NAMES.filter((name) => !idOf.has(name));
  print(`대상 스프레드시트: ${title}`);
  print(`이미 있는 탭: ${list(existing)}`);
  print(`새로 만들 탭: ${list(missing)}`);
  print(`그 밖의 탭 ${tabs.length - existing.length}개는 건드리지 않습니다.`);

  const issues = await findIssues(client, [...idOf.keys()], existing, missing);
  if (issues.length > 0) throw new StoreError("corrupt_data", issues.join("\n"));

  // 사용자가 적은 메모는 덮어쓰지 않는다. 비어 있을 때만 단다.
  const repairs: { name: TabName; guard: TabGuard }[] = [];
  for (const name of existing) {
    const guard = GUARDS[name];
    if (!guard) continue;
    const { isProtected, note } = await client.readGuard(name);
    if (isProtected && note) continue;
    repairs.push({
      name,
      guard: {
        ...(!note && { note: guard.note }),
        ...(!isProtected && { warning: guard.warning }),
      },
    });
  }

  if (missing.length > 0) {
    await client.createTabs(
      missing.map((name) => ({ title: name, header: TAB_COLUMNS[name], ...GUARDS[name] })),
      [...idOf.values()],
    );
    print(`탭을 만들었습니다: ${list(missing)}`);
  }
  for (const { name, guard } of repairs) {
    await client.addGuard({ id: idOf.get(name)!, title: name }, guard);
    print(`${name} 탭에 빠진 메모나 보호 범위를 더했습니다.`);
  }
  if (missing.length === 0 && repairs.length === 0) {
    print(`모두 이미 준비되어 있습니다. ${NOTHING_CHANGED}`);
  }
}

/** 없는 것만 만들고 있는 내용은 고치지 않는다. 종료 코드를 돌려준다. */
export async function runSheetsInit(
  client: SheetsClient,
  print: (line: string) => void,
): Promise<0 | 1> {
  try {
    await initialize(client, print);
    return 0;
  } catch (error) {
    if (!(error instanceof StoreError)) throw error;
    print(error.message);
    if (error.code === "corrupt_data") print(NOTHING_CHANGED);
    return 1;
  }
}
