// 단위 테스트용 가짜 Google 서버. 네트워크를 쓰지 않는다.
import { generateKeyPairSync } from "node:crypto";
import type { Cell, SheetsConfig } from "./client";
import type { HttpOptions } from "./retry";

export const FAKE_TOKEN = "fake-access-token";
/** 오류 응답에 섞어 두고, 우리 오류 문장에 새지 않는지 본다. */
export const LEAK = "bot@example.com secret detail";

const { privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
});

/** token: 접근 토큰, read: 읽기, structure: 탭과 메모, append와 update: 행 쓰기 */
export type RequestKind = "token" | "read" | "structure" | "append" | "update";

interface FakeTab {
  id: number;
  /** 시트의 마지막 행. 없으면 maxRows */
  rowCount?: number;
  values: Cell[][];
  note: string;
  protections: { range: object; warningOnly?: boolean }[];
}

type Interceptor = () => Response;

interface FakeValue {
  stringValue?: string;
  numberValue?: number;
  boolValue?: boolean;
}

interface StructureRequest {
  addSheet?: { properties: { sheetId: number; title: string } };
  updateCells?: {
    start?: { sheetId: number };
    range?: { sheetId: number; startRowIndex: number; startColumnIndex: number; endColumnIndex: number };
    fields: string;
    rows: { values: { note?: string; userEnteredValue?: FakeValue }[] }[];
  };
  appendDimension?: { sheetId: number; dimension: "ROWS"; length: number };
  addProtectedRange?: {
    protectedRange: { range: { sheetId: number }; warningOnly: boolean };
  };
}

export class FakeGoogle {
  tabs = new Map<string, FakeTab>();
  readonly requests: { kind: RequestKind; url: URL; init: RequestInit }[] = [];
  readonly sleeps: number[] = [];
  /** 시트의 마지막 행. 실제 새 탭과 같다. */
  maxRows = 1000;
  private time = Date.parse("2026-12-28T00:00:00Z");
  private readonly interceptors: [RequestKind, Interceptor][] = [];

  readonly config: SheetsConfig = {
    clientEmail: "bot@example.com",
    privateKey,
    spreadsheetId: "fake-sheet-id",
  };

  readonly http: Partial<HttpOptions> = {
    fetch: async (url, init) => this.handle(new URL(url), init),
    now: () => this.time,
    sleep: async (ms) => {
      this.sleeps.push(ms);
      this.time += ms;
    },
    random: () => 0,
  };

  addTab(title: string, values: Cell[][] = []): FakeTab {
    const tab = { id: this.tabs.size, values, note: "", protections: [] };
    this.tabs.set(title, tab);
    return tab;
  }

  /** 이 종류의 다음 요청부터 차례로 끼어든다. 던지면 연결 실패가 된다. */
  intercept(kind: RequestKind, ...interceptors: Interceptor[]): void {
    this.interceptors.push(...interceptors.map((each) => [kind, each] as [RequestKind, Interceptor]));
  }

  count(...kinds: RequestKind[]): number {
    return this.requests.filter(({ kind }) => kinds.includes(kind)).length;
  }

  private handle(url: URL, init: RequestInit): Response {
    const kind = this.kindOf(url, init);
    this.requests.push({ kind, url, init });
    const index = this.interceptors.findIndex(([each]) => each === kind);
    if (index >= 0) return this.interceptors.splice(index, 1)[0][1]();
    return this.respond(kind, url, init);
  }

  private kindOf(url: URL, init: RequestInit): RequestKind {
    if (url.host === "oauth2.googleapis.com") return "token";
    if (init.method === "GET") return "read";
    if (url.pathname.endsWith("/values:batchUpdate")) return "update";
    return url.pathname.endsWith(":batchUpdate") ? "structure" : "append";
  }

  private respond(kind: RequestKind, url: URL, init: RequestInit): Response {
    if (kind === "token") return Response.json({ access_token: FAKE_TOKEN, expires_in: 3600 });
    if (kind === "read") return this.read(url);
    const body = JSON.parse(init.body as string);
    if (kind === "structure") return this.changeStructure(body.requests);
    if (kind === "append") {
      const name = /^'(.+)'!A:/.exec(decodeURIComponent(url.pathname.split("/values/")[1]))![1];
      this.tabs.get(name)!.values.push(...body.values);
      return Response.json({});
    }
    for (const { range, values } of body.data) {
      const [, name, row] = /^'(.+)'!A(\d+):/.exec(range)!;
      const cells = (this.tabs.get(name)!.values[Number(row) - 1] ??= []);
      (values[0] as (Cell | null)[]).forEach((value, column) => {
        cells[column] = value ?? cells[column] ?? "";
      });
    }
    return Response.json({});
  }

  private read(url: URL): Response {
    const ranges = url.searchParams.getAll("ranges");
    const found = ranges.map((range) => this.tabs.get(/^'(.+)'/.exec(range)![1]));
    if (found.includes(undefined)) {
      return Response.json({ error: { message: `Unable to parse range: ${ranges}` } }, { status: 400 });
    }
    if (url.pathname.endsWith("/values:batchGet")) {
      const outside = ranges.some((range) => Number(/!(\d+):\d+$/.exec(range)?.[1] ?? 1) > this.maxRows);
      if (outside) {
        return Response.json({ error: { message: `Range exceeds grid limits. ${LEAK}` } }, { status: 400 });
      }
      return Response.json({
        valueRanges: found.map((tab, index) => ({
          values: selectRange(tab!.values, ranges[index]),
        })),
      });
    }
    if (ranges.length > 0) {
      const { note, protections } = found[0]!;
      return Response.json({
        sheets: [
          { protectedRanges: protections, data: [{ rowData: [{ values: [{ note }] }] }] },
        ],
      });
    }
    return Response.json({
      properties: { title: "가짜 시트" },
      sheets: [...this.tabs].map(([title, { id, rowCount = this.maxRows }]) => ({
        // 실제처럼 값이 0인 숫자는 뺀다.
        properties: { title, ...(id !== 0 && { sheetId: id }), gridProperties: { rowCount } },
      })),
    });
  }

  /** 실제 서버처럼 하나라도 틀리면 아무것도 적용하지 않는다. */
  private changeStructure(requests: StructureRequest[]): Response {
    const next = structuredClone(this.tabs);
    const byId = (id: number) => [...next.values()].find((tab) => tab.id === id);
    for (const { addSheet, updateCells, addProtectedRange, appendDimension } of requests) {
      if (addSheet) {
        const { sheetId, title } = addSheet.properties;
        const taken = [...next.keys()].some((each) => each.toLowerCase() === title.toLowerCase());
        if (taken || byId(sheetId)) return failure(400)();
        next.set(title, { id: sheetId, values: [], note: "", protections: [] });
      } else if (appendDimension) {
        const tab = byId(appendDimension.sheetId);
        if (!tab) return failure(400)();
        tab.rowCount = (tab.rowCount ?? this.maxRows) + appendDimension.length;
      } else if (updateCells?.range) {
        // 범위를 통째로 바꾼다. 넘긴 행이 채우지 못한 칸은 비운다.
        const { sheetId, startRowIndex: top, startColumnIndex: left, endColumnIndex: right } = updateCells.range;
        const tab = byId(sheetId);
        if (!tab || top + updateCells.rows.length > (tab.rowCount ?? this.maxRows)) return failure(400)();
        const last = Math.max(tab.values.length, top + updateCells.rows.length);
        for (let row = top; row < last; row += 1) {
          const cells = (tab.values[row] ??= []);
          for (let column = left; column < right; column += 1) {
            const value = updateCells.rows[row - top]?.values[column - left]?.userEnteredValue;
            cells[column] = value?.stringValue ?? value?.numberValue ?? value?.boolValue ?? "";
          }
        }
      } else if (updateCells?.start) {
        const tab = byId(updateCells.start.sheetId);
        if (!tab) return failure(400)();
        const { values } = updateCells.rows[0];
        // 실제 서버는 fields에 적은 것만, 적었으면 값이 없어도 바꾼다.
        const fields = updateCells.fields.split(",");
        if (fields.includes("userEnteredValue")) {
          tab.values[0] = values.map((cell) => cell.userEnteredValue?.stringValue ?? "");
        }
        if (fields.includes("note")) tab.note = values[0].note ?? "";
      } else if (addProtectedRange) {
        const { range, warningOnly } = addProtectedRange.protectedRange;
        const tab = byId(range.sheetId);
        if (!tab) return failure(400)();
        tab.protections.push({ range, warningOnly });
      }
    }
    this.tabs = next;
    return Response.json({});
  }
}

function selectRange(values: Cell[][], range: string): Cell[][] {
  const [, from, to] = /!(\d+):(\d+)$/.exec(range) ?? [];
  if (from) {
    const rows = values.slice(Number(from) - 1, Number(to));
    // 실제 서버는 끝의 빈 행을 뺀다.
    return rows.slice(0, rows.findLastIndex((cells) => cells.some((cell) => cell !== "")) + 1);
  }
  const letter = /!([A-Z]):\1$/.exec(range)?.[1];
  if (!letter) return values;
  return values.map((cells) => [cells[letter.charCodeAt(0) - 65] ?? ""]);
}

export function failure(status: number, headers?: Record<string, string>): Interceptor {
  return () => Response.json({ error: { message: LEAK } }, { status, headers });
}

export function timeout(): never {
  throw new DOMException(LEAK, "TimeoutError");
}
