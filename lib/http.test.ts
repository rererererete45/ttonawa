import { gunzipSync } from "node:zlib";
import { expect, test } from "vitest";
import { jsonWithEtag } from "./http";

const ask = (headers: Record<string, string> = {}) => new Request("https://x.test/api/listening", { headers });
const big = { text: "가나다 zorp ".repeat(200_000) };

test("큰 응답은 줄여 보내고, 작은 응답과 줄인 것을 못 읽는 곳에는 그대로 보낸다", async () => {
  const packed = jsonWithEtag(ask({ "accept-encoding": "gzip, br" }), big);
  expect(packed.headers.get("content-encoding")).toBe("gzip");
  const body = Buffer.from(await packed.arrayBuffer());
  expect(body.length).toBeLessThan(100_000);
  expect(JSON.parse(gunzipSync(body).toString())).toEqual(big);
  for (const response of [jsonWithEtag(ask(), big), jsonWithEtag(ask({ "accept-encoding": "gzip" }), { text: "zorp" })]) {
    expect(response.headers.get("content-encoding")).toBeNull();
    expect(response.headers.get("etag")).toMatch(/^"/);
  }
});

test("바뀐 것이 없으면 내용을 보내지 않는다", async () => {
  const etag = jsonWithEtag(ask(), big).headers.get("etag")!;
  const again = jsonWithEtag(ask({ "if-none-match": `W/${etag}`, "accept-encoding": "gzip" }), big);
  expect([again.status, await again.text()]).toEqual([304, ""]);
});
