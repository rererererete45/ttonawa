import "server-only";
import { randomInt } from "node:crypto";
import { StoreError } from "../errors";
import { TokenSource, type ServiceAccount } from "./auth";
import {
  Budget,
  DEFAULT_HTTP_OPTIONS,
  TemporaryFailure,
  type HttpOptions,
  type HttpResult,
} from "./retry";

const API_URL = "https://sheets.googleapis.com/v4/spreadsheets";

export interface SheetsConfig extends ServiceAccount {
  spreadsheetId: string;
}

export type Cell = string | number | boolean;
/** null인 칸은 건드리지 않는다. 빈 문자열은 칸을 비운다. */
export type RowValues = (Cell | null)[];

/** 읽을 곳. 탭 전체거나, 탭의 열 하나(0부터)거나, 탭의 행 범위(1부터, 끝도 포함) */
export type ReadTarget =
  | string
  | { tab: string; column: number }
  | { tab: string; from: number; to: number };

/** 읽으려는 첫 행이 시트의 마지막 행보다 아래다. 읽던 자리의 행이 지워졌을 때 생긴다. */
export class OutOfGridError extends StoreError {
  constructor() {
    super("unavailable", "시트에 없는 행을 읽으려고 했습니다.");
  }
}

export interface RowUpdate {
  /** 1부터 세는 행 번호 */
  row: number;
  values: RowValues;
}

/** 사람이 시트에서 실수로 고치지 않게 하는 표시 */
export interface TabGuard {
  /** 첫 칸에 다는 메모 */
  note?: string;
  /** 탭 전체를 고칠 때 경고를 띄운다. 막지는 않는다. */
  warning?: string;
}

export interface NewTab extends TabGuard {
  title: string;
  header: readonly string[];
}

const protectTab = (sheetId: number, description: string) => ({
  addProtectedRange: {
    // 행과 열을 적지 않으면 탭 전체다.
    protectedRange: { range: { sheetId }, description, warningOnly: true },
  },
});

export function quoteTab(tab: string): string {
  return `'${tab.replaceAll("'", "''")}'`;
}

function columnLetter(index: number): string {
  let letters = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  }
  return letters;
}

/** 글자는 언제나 글자로 넣는다. `=`로 시작해도 수식이 되지 않는다. */
const toCellData = (value: Cell) => ({
  userEnteredValue:
    typeof value === "string"
      ? { stringValue: value }
      : typeof value === "number"
        ? { numberValue: value }
        : { boolValue: value },
});

const rowRange = (tab: string, { row, values }: RowUpdate): string =>
  `${quoteTab(tab)}!A${row}:${columnLetter(values.length - 1)}${row}`;

/**
 * Sheets API에서 쓰는 요청만 감싼다. 탭은 만들 수만 있고 지우거나 바꾸지 못한다.
 * 행 쓰기는 항상 valueInputOption=RAW다. 바꾸는 방법을 두지 않아서
 * `=`로 시작하는 입력이 수식으로 실행되지 않는다.
 */
export class SheetsClient {
  readonly spreadsheetId: string;
  private readonly options: HttpOptions;
  private readonly tokens: TokenSource;

  constructor(config: SheetsConfig, options: Partial<HttpOptions> = {}) {
    this.spreadsheetId = config.spreadsheetId;
    this.options = { ...DEFAULT_HTTP_OPTIONS, ...options };
    this.tokens = new TokenSource(config, this.options.now);
  }

  newBudget(): Budget {
    return new Budget(
      this.options,
      () =>
        new StoreError(
          "unavailable",
          "Google 시트가 응답하지 않거나 요청이 너무 많습니다. 잠시 뒤 다시 시도해 주세요.",
        ),
    );
  }

  /** 스프레드시트의 제목과 모든 탭 */
  async describe(
    budget = this.newBudget(),
  ): Promise<{ title: string; tabs: { id: number; title: string }[] }> {
    const { status, body } = await budget.retry(() =>
      this.call(
        budget,
        "GET",
        "?fields=properties.title,sheets.properties(sheetId,title)",
      ),
    );
    if (status !== 200) throw this.failure(status, body, []);
    const { properties, sheets } = body as {
      properties: { title: string };
      // Google은 값이 0인 숫자를 응답에서 뺄 수 있다.
      sheets: { properties: { sheetId?: number; title: string } }[];
    };
    return {
      title: properties.title,
      tabs: sheets.map((sheet) => ({
        id: sheet.properties.sheetId ?? 0,
        title: sheet.properties.title,
      })),
    };
  }

  /**
   * 탭, 머리글, 메모, 보호 범위를 요청 하나로 만든다. Google은 요청 하나를 전부 적용하거나
   * 전혀 적용하지 않으므로 머리글 없는 탭이 남지 않는다.
   */
  async createTabs(
    tabs: readonly NewTab[],
    usedIds: readonly number[],
    budget = this.newBudget(),
  ): Promise<void> {
    // 머리글을 같은 요청에서 쓰려면 탭의 ID를 미리 정해야 한다.
    const used = new Set(usedIds);
    const requests = tabs.flatMap(({ title, header, note, warning }) => {
      let sheetId: number;
      do sheetId = randomInt(1, 2 ** 31);
      while (used.has(sheetId));
      used.add(sheetId);
      return [
        { addSheet: { properties: { sheetId, title } } },
        {
          updateCells: {
            start: { sheetId, rowIndex: 0, columnIndex: 0 },
            // stringValue는 수식이나 숫자로 해석되지 않는다.
            rows: [
              {
                values: header.map((name, column) => ({
                  userEnteredValue: { stringValue: name },
                  ...(note && column === 0 && { note }),
                })),
              },
            ],
            fields: "userEnteredValue,note",
          },
        },
        ...(warning ? [protectTab(sheetId, warning)] : []),
      ];
    });
    await this.postOnce(
      ":batchUpdate",
      { requests },
      tabs.map(({ title }) => title),
      budget,
      "탭이 만들어졌는지 확인하지 못했습니다. 같은 명령을 다시 실행해 주세요. 이미 만들어졌으면 아무것도 바꾸지 않습니다.",
    );
  }

  /** 탭 전체에 보호 범위가 있는지와 첫 칸의 메모를 읽는다. */
  async readGuard(
    tab: string,
    budget = this.newBudget(),
  ): Promise<{ isProtected: boolean; note: string }> {
    const query = new URLSearchParams({
      ranges: `${quoteTab(tab)}!A1`,
      fields: "sheets(protectedRanges(range),data.rowData.values.note)",
    });
    const { status, body } = await budget.retry(() =>
      this.call(budget, "GET", `?${query}`),
    );
    if (status !== 200) throw this.failure(status, body, [tab]);
    const [sheet] = (body as {
      sheets?: {
        protectedRanges?: { range?: Record<string, number> }[];
        data?: { rowData?: { values?: { note?: string }[] }[] }[];
      }[];
    }).sheets ?? [];
    return {
      isProtected: (sheet?.protectedRanges ?? []).some(({ range }) =>
        Object.keys(range ?? {}).every((key) => key === "sheetId"),
      ),
      note: sheet?.data?.[0]?.rowData?.[0]?.values?.[0]?.note ?? "",
    };
  }

  /** 있는 탭에 메모와 보호 범위만 더한다. 칸의 값은 건드리지 않는다. */
  async addGuard(
    tab: { id: number; title: string },
    { note, warning }: TabGuard,
    budget = this.newBudget(),
  ): Promise<void> {
    const requests = [
      ...(note
        ? [
            {
              updateCells: {
                start: { sheetId: tab.id, rowIndex: 0, columnIndex: 0 },
                rows: [{ values: [{ note }] }],
                fields: "note",
              },
            },
          ]
        : []),
      ...(warning ? [protectTab(tab.id, warning)] : []),
    ];
    await this.postOnce(
      ":batchUpdate",
      { requests },
      [tab.title],
      budget,
      "메모와 보호 범위가 추가됐는지 확인하지 못했습니다. 같은 명령을 다시 실행해 주세요.",
    );
  }

  /**
   * 여러 곳을 요청 한 번으로 읽는다. 첫 행부터, 넘긴 순서대로 돌려준다.
   * headerOnly면 첫 행만 읽는다.
   */
  async batchGet(
    targets: readonly ReadTarget[],
    budget = this.newBudget(),
    { headerOnly = false } = {},
  ): Promise<Cell[][][]> {
    const query = new URLSearchParams({
      majorDimension: "ROWS",
      valueRenderOption: "UNFORMATTED_VALUE",
      // 시트에서 직접 친 날짜가 46000 같은 숫자로 읽히지 않게 한다.
      dateTimeRenderOption: "FORMATTED_STRING",
      // 사람이 보기 좋게 넣는 줄바꿈과 빈칸을 뺀다. 받는 양이 줄어 큰 탭도 제한 시간 안에 온다.
      prettyPrint: "false",
    });
    for (const target of targets) {
      if (typeof target === "string") {
        query.append("ranges", quoteTab(target) + (headerOnly ? "!1:1" : ""));
      } else if ("from" in target) {
        query.append("ranges", `${quoteTab(target.tab)}!${target.from}:${target.to}`);
      } else {
        const letter = columnLetter(target.column);
        query.append("ranges", `${quoteTab(target.tab)}!${letter}:${letter}`);
      }
    }

    const { status, body } = await budget.retry(() =>
      this.call(budget, "GET", `/values:batchGet?${query}`),
    );
    if (status !== 200) {
      const tabs = targets.map((each) => (typeof each === "string" ? each : each.tab));
      throw this.failure(status, body, tabs);
    }

    const ranges = (body as { valueRanges?: { values?: Cell[][] }[] })
      .valueRanges;
    if (ranges?.length !== targets.length) {
      throw new StoreError("unavailable", "Google 시트의 응답이 올바르지 않습니다.");
    }
    return ranges.map((range) => range.values ?? []);
  }

  /**
   * 넘긴 행을 모든 행의 아래에 요청 하나로 넣는다.
   * 가운데 빈 행이 있어도 아래에 넣도록 A1이 아니라 열 전체를 범위로 준다.
   * 모든 탭은 첫 열이 늘 차 있어야 한다.
   * 응답의 행 번호는 돌려주지 않는다. 동시에 넣으면 Google이 두 쪽에 같은 번호를 알려 주기도 한다.
   */
  async append(
    tab: string,
    rows: readonly RowValues[],
    budget = this.newBudget(),
  ): Promise<void> {
    if (rows.length === 0) return;
    const width = Math.max(...rows.map((row) => row.length));
    const range = encodeURIComponent(`${quoteTab(tab)}!A:${columnLetter(width - 1)}`);
    // INSERT_ROWS는 표 아래에 다른 내용이 있어도 덮어쓰지 않고 밀어낸다.
    const path = `/values/${range}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`;
    await this.postOnce(path, { values: rows }, [tab], budget);
  }

  /**
   * 여러 행을 요청 하나로 고친다. 고칠 행이 없으면 보내지 않는다.
   * 같은 값을 두 번 써도 결과가 같으므로 결과를 몰라도 다시 보낸다.
   * 보낼 때마다 prepare를 다시 불러 행 번호를 새로 구한다. 기다리는 동안 시트가 정렬되면
   * 예전 번호가 다른 행을 가리키기 때문이다.
   */
  async updateRows(
    tab: string,
    prepare: () => Promise<RowUpdate[]>,
    budget = this.newBudget(),
  ): Promise<void> {
    let maybeWritten = false;
    try {
      const result = await budget.retry(async () => {
        const updates = await prepare();
        if (updates.length === 0) return { status: 200, body: undefined };
        const data = updates.map((update) => ({
          range: rowRange(tab, update),
          values: [update.values],
        }));
        try {
          return await this.call(budget, "POST", "/values:batchUpdate", {
            valueInputOption: "RAW",
            data,
          });
        } catch (error) {
          if (error instanceof TemporaryFailure && !error.rejected) {
            maybeWritten = true;
          }
          throw error;
        }
      });
      if (result.status !== 200) {
        throw this.failure(result.status, result.body, [tab]);
      }
    } catch (error) {
      throw maybeWritten ? this.unknownWrite() : error;
    }
  }

  /**
   * 머리글 아래를 넘긴 행으로 통째로 바꾼다. Google은 요청 하나를 전부 적용하거나 전혀 적용하지 않고,
   * 넘긴 행이 채우지 못한 칸은 비운다. 그래서 반만 쓰인 표나 예전 행이 남지 않는다.
   * 두 번 해도 결과가 같으므로 결과를 몰라도 다시 보낸다.
   */
  async replaceRows(
    tab: string,
    header: readonly string[],
    rows: readonly (readonly Cell[])[],
    budget = this.newBudget(),
  ): Promise<void> {
    let maybeWritten = false;
    try {
      const { status, body } = await budget.retry(async () => {
        // 보낼 때마다 크기를 다시 본다. 앞의 요청이 이미 행을 늘렸을 수 있다.
        const { id, rowCount } = await this.gridOf(tab, budget);
        const [[found = []]] = await this.batchGet([tab], budget, { headerOnly: true });
        if (header.some((name, index) => String(found[index] ?? "").trim() !== name)) {
          throw new StoreError(
            "not_initialized",
            `${tab} 탭의 첫 행이 명세서와 달라요. 머리글을 원래대로 고쳐 주세요.`,
          );
        }
        const missing = Math.max(rows.length + 1, 2) - rowCount;
        const requests = [
          ...(missing > 0
            ? [{ appendDimension: { sheetId: id, dimension: "ROWS", length: missing } }]
            : []),
          {
            updateCells: {
              // 끝 행을 적지 않으면 탭의 마지막 행까지다. 사용자가 오른쪽에 만든 열은 건드리지 않는다.
              range: { sheetId: id, startRowIndex: 1, startColumnIndex: 0, endColumnIndex: header.length },
              rows: rows.map((cells) => ({ values: cells.map(toCellData) })),
              fields: "userEnteredValue",
            },
          },
        ];
        try {
          return await this.call(budget, "POST", ":batchUpdate", { requests });
        } catch (error) {
          if (error instanceof TemporaryFailure && !error.rejected) maybeWritten = true;
          throw error;
        }
      });
      if (status !== 200) throw this.failure(status, body, [tab]);
    } catch (error) {
      throw maybeWritten ? this.unknownWrite() : error;
    }
  }

  /** 탭의 ID와 행 수 */
  private async gridOf(tab: string, budget: Budget): Promise<{ id: number; rowCount: number }> {
    const fields = "sheets.properties(sheetId,title,gridProperties.rowCount)";
    const { status, body } = await this.call(budget, "GET", `?fields=${fields}`);
    if (status !== 200) throw this.failure(status, body, [tab]);
    const { sheets } = body as {
      sheets: { properties: { sheetId?: number; title: string; gridProperties?: { rowCount?: number } } }[];
    };
    const found = sheets.find(({ properties }) => properties.title === tab)?.properties;
    if (!found) {
      throw new StoreError("not_initialized", `시트가 초기화되지 않았습니다. 탭이 없습니다: ${tab}`);
    }
    return { id: found.sheetId ?? 0, rowCount: found.gridProperties?.rowCount ?? 0 };
  }

  /**
   * 겹치면 안 되는 쓰기. 429는 처리되지 않은 것이 확실해서 다시 보낸다.
   * 시간 초과와 5xx는 이미 처리됐을 수 있어 다시 보내지 않고 멈춘다.
   */
  private async postOnce(
    path: string,
    body: object,
    tabs: readonly string[],
    budget: Budget,
    unknownMessage?: string,
  ): Promise<unknown> {
    let result: HttpResult;
    try {
      result = await budget.retry(
        () => this.call(budget, "POST", path, body),
        (failure) => failure.rejected,
      );
    } catch (error) {
      throw error instanceof TemporaryFailure
        ? this.unknownWrite(unknownMessage)
        : error;
    }
    if (result.status !== 200) {
      throw this.failure(result.status, result.body, tabs);
    }
    return result.body;
  }

  /** 요청 한 번. 토큰이 거절되면 처리되지 않은 것이므로 새 토큰으로 한 번 더 보낸다. */
  private async call(
    budget: Budget,
    method: string,
    path: string,
    body?: object,
  ): Promise<HttpResult> {
    const send = async () => {
      // 토큰 요청은 다시 보내도 안전하므로 여기서 재시도를 끝낸다.
      const token = await budget.retry(() => this.tokens.get(budget));
      const result = await budget.send(
        `${API_URL}/${encodeURIComponent(this.spreadsheetId)}${path}`,
        {
          method,
          headers: {
            authorization: `Bearer ${token}`,
            ...(body && { "content-type": "application/json" }),
          },
          body: body && JSON.stringify(body),
        },
      );
      if (result.status === 401) this.tokens.discard(token);
      return result;
    };
    const first = await send();
    return first.status === 401 ? send() : first;
  }

  private unknownWrite(
    message = "저장됐는지 확인하지 못했습니다. 다시 저장하기 전에 목록을 새로 열어 확인해 주세요.",
  ): StoreError {
    return new StoreError("write_unknown", message);
  }

  /** Google의 오류 문장은 시트 내용을 담을 수 있어 그대로 옮기지 않는다. */
  private failure(
    status: number,
    body: unknown,
    tabs: readonly string[],
  ): StoreError {
    if (status === 401 || status === 403) {
      return new StoreError(
        "access_denied",
        "시트에 접근할 권한이 없습니다. 시트를 서비스 계정에 편집자로 공유했는지, Google Sheets API를 켰는지 확인해 주세요.",
      );
    }
    if (status === 404) {
      return new StoreError(
        "access_denied",
        "시트를 찾을 수 없습니다. 환경변수의 시트 ID를 확인해 주세요.",
      );
    }
    const reason = (body as { error?: { message?: unknown } } | undefined)?.error
      ?.message;
    if (
      status === 400 &&
      typeof reason === "string" &&
      reason.startsWith("Unable to parse range")
    ) {
      const missing = tabs.filter((tab) => reason.includes(tab));
      const names = (missing.length > 0 ? missing : tabs).join(", ");
      return new StoreError(
        "not_initialized",
        `시트가 초기화되지 않았습니다. 탭이 없습니다: ${names}`,
      );
    }
    if (status === 400 && typeof reason === "string" && reason.includes("exceeds grid limits")) {
      return new OutOfGridError();
    }
    return new StoreError(
      "unavailable",
      `Google 시트가 요청을 거절했습니다. (HTTP ${status})`,
    );
  }
}
