import { expect, test } from "vitest";
import { jsonWithEtag } from "./http";
import { askPacked, readJson } from "./packed";

const ask = (headers: Record<string, string> = {}) => new Request("https://x.test/api/listening", { headers });
const big = { text: "가나다 zorp ".repeat(200_000) };

test("화면이 풀 수 있다고 한 큰 응답만 줄여 보내고, 화면은 그것을 그대로 읽는다", async () => {
  const packed = jsonWithEtag(ask(askPacked()), big);
  expect((await packed.clone().arrayBuffer()).byteLength).toBeLessThan(100_000);
  expect(await readJson(packed)).toEqual(big);
  // 예전 버전의 화면은 풀 줄 모른다. 줄인 것을 읽을 수 있다는 브라우저의 말만으로는 줄이지 않는다.
  for (const response of [jsonWithEtag(ask({ "accept-encoding": "gzip, br" }), big), jsonWithEtag(ask(askPacked()), { text: "zorp" })]) {
    expect(response.headers.get("x-packed")).toBeNull();
    expect(response.headers.get("etag")).toMatch(/^"/);
    expect(await response.json()).toHaveProperty("text");
  }
  // Next가 지우는 머리글이라 쓰면 안 된다.
  expect(packed.headers.get("content-encoding")).toBeNull();
});

test("바뀐 것이 없으면 내용을 보내지 않는다", async () => {
  const etag = jsonWithEtag(ask(), big).headers.get("etag")!;
  const again = jsonWithEtag(ask({ "if-none-match": `W/${etag}`, ...askPacked() }), big);
  expect([again.status, await again.text()]).toEqual([304, ""]);
});

test("다 받았는데 JSON이 아니면 null이고, 받다가 끊기면 던진다", async () => {
  expect(await readJson(new Response("\u001f\u008b 읽을 수 없는 글"))).toBeNull();
  const cut = new ReadableStream({ start: (controller) => controller.error(new TypeError("끊김")) });
  await expect(readJson(new Response(cut))).rejects.toThrow();
});
