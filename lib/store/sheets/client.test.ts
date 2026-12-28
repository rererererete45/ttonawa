import { beforeEach, describe, expect, test } from "vitest";
import { StoreError } from "../errors";
import { SheetsClient } from "./client";
import { failure, FAKE_TOKEN, FakeGoogle, timeout } from "./fake-google";

let google: FakeGoogle;
let client: SheetsClient;

beforeEach(() => {
  google = new FakeGoogle();
  google.addTab("settings", [["key", "value"]]);
  client = new SheetsClient(google.config, google.http);
});

async function errorOf(run: Promise<unknown>): Promise<StoreError> {
  const error = await run.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(StoreError);
  return error as StoreError;
}

describe("쓰기", () => {
  test("항상 RAW로 쓰고, 추가는 행을 끼워 넣는다", async () => {
    await client.append("settings", [["a", "=1+1"]]);
    await client.updateRows("settings", async () => [{ row: 2, values: [null, "=2+2"] }]);
    const [append] = google.requests.filter(({ kind }) => kind === "append");
    expect(append.url.searchParams.get("valueInputOption")).toBe("RAW");
    expect(append.url.searchParams.get("insertDataOption")).toBe("INSERT_ROWS");
    const [update] = google.requests.filter(({ kind }) => kind === "update");
    expect(JSON.parse(update.init.body as string).valueInputOption).toBe("RAW");
    expect(await client.batchGet(["settings"])).toEqual([[["key", "value"], ["a", "=2+2"]]]);
  });

  test("쓸 행이 없으면 요청하지 않는다", async () => {
    await client.append("settings", []);
    await client.updateRows("settings", async () => []);
    expect(google.requests).toHaveLength(0);
  });

  test("429면 간격을 늘리며 다시 보내고 한 번만 들어간다", async () => {
    google.intercept("append", failure(429), failure(429), failure(429));
    await client.append("settings", [["a", "1"]]);
    expect(google.sleeps).toEqual([250, 500, 1000]);
    expect(google.tabs.get("settings")!.values).toHaveLength(2);
  });

  test("서버가 알려 준 Retry-After를 지킨다", async () => {
    google.intercept("read", failure(429, { "retry-after": "7" }));
    await client.batchGet(["settings"]);
    expect(google.sleeps).toEqual([7000]);
  });

  test("계속 429면 다섯 번 만에 멈춘다", async () => {
    google.intercept("append", ...Array.from({ length: 9 }, () => failure(429)));
    expect((await errorOf(client.append("settings", [["a", "1"]]))).code).toBe("unavailable");
    expect(google.count("append")).toBe(5);
  });

  test.each([
    ["503", failure(503)],
    ["시간 초과", timeout],
  ])("추가는 결과를 모르면 겹칠 수 있어 다시 보내지 않는다: %s", async (_name, interceptor) => {
    google.intercept("append", interceptor);
    expect((await errorOf(client.append("settings", [["a", "1"]]))).code).toBe("write_unknown");
    expect(google.count("append")).toBe(1);
  });

  test("고치기는 503이어도 행 번호를 새로 구해 다시 보낸다", async () => {
    google.intercept("update", failure(503));
    let row = 2;
    await client.updateRows("settings", async () => [{ row: row++, values: ["a", "1"] }]);
    expect(google.count("update")).toBe(2);
    expect(google.tabs.get("settings")!.values[2]).toEqual(["a", "1"]);
  });
});

test("접근 토큰을 재사용하고, 401이면 새로 받아 한 번 더 보낸다", async () => {
  await client.batchGet(["settings"]);
  await client.batchGet(["settings"]);
  expect(google.count("token")).toBe(1);
  google.intercept("read", failure(401));
  await client.batchGet(["settings"]);
  expect(google.count("token")).toBe(2);
});

test("없는 탭을 읽으면 초기화가 필요하다고 알린다", async () => {
  const error = await errorOf(client.batchGet(["words"]));
  expect(error).toMatchObject({ code: "not_initialized", message: expect.stringContaining("words") });
});

test.each<[string, (fake: FakeGoogle) => void]>([
  ["토큰 거절", (fake) => fake.intercept("token", failure(400))],
  ["권한 없음", (fake) => fake.intercept("read", failure(403))],
  ["시트 없음", (fake) => fake.intercept("read", failure(404))],
  ["잘못된 요청", (fake) => fake.intercept("read", failure(400))],
  ["계속 시간 초과", (fake) => fake.intercept("read", ...Array.from({ length: 5 }, () => timeout))],
])("오류에 키, 토큰, 이메일, 시트 ID, Google의 문장을 넣지 않는다: %s", async (_name, arrange) => {
  arrange(google);
  const error = await errorOf(client.batchGet(["settings"]));
  expect(error.cause).toBeUndefined();
  const text = `${error.stack}\n${JSON.stringify(error)}`;
  for (const secret of ["bot@example.com", "secret detail", FAKE_TOKEN, google.config.spreadsheetId, "PRIVATE KEY-"]) {
    expect(text).not.toContain(secret);
  }
});

test("잘못된 비밀키는 내용을 보이지 않고 알린다", async () => {
  const broken = new SheetsClient({ ...google.config, privateKey: "broken-key-value" }, google.http);
  const error = await errorOf(broken.describe());
  expect(error.message).toContain("GOOGLE_PRIVATE_KEY");
  expect(error.stack).not.toContain("broken-key-value");
});
