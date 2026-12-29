import { afterEach, describe, expect, test, vi } from "vitest";
import { createWord, findCreated, hasValues, loadWords, updateWord } from "./client";
import type { Word } from "./rules";

const NEW = { word: "made up", pos: "숙어", meaning: "지어낸", topic: "", memo: "" };
const WORD: Word = {
  ...NEW, word_id: "D-00-001", book: "D", day: 0, no: 1, archived: false, updated_at: "",
};
const answer = (status: number, body?: unknown, headers?: HeadersInit) => {
  const fetch = vi.fn(async () =>
    body === undefined ? new Response("<html>", { status }) : Response.json(body, { status, headers }),
  );
  vi.stubGlobal("fetch", fetch);
  return fetch;
};
afterEach(() => vi.unstubAllGlobals());

describe("저장 결과", () => {
  test.each<[string, number, unknown, string]>([
    ["추가됨", 201, { word: WORD }, "saved"],
    ["잘못된 값", 400, { code: "invalid_input", error: "x", fields: { word: "비었어요" } }, "invalid"],
    ["로그인 만료", 401, { error: "x" }, "signed_out"],
    ["다른 곳에서 보낸 요청", 403, { code: "bad_origin", error: "x" }, "failed"],
    ["없는 단어", 404, { code: "not_found", error: "x" }, "failed"],
    ["시트가 바쁨", 503, { code: "unavailable", error: "x" }, "failed"],
    ["저장 여부를 모름", 504, { code: "write_unknown", error: "x" }, "unknown"],
    ["예상하지 못한 오류", 500, { code: "internal", error: "x" }, "unknown"],
    ["Vercel의 시간 초과 화면", 504, undefined, "unknown"],
    ["답이 이상한 성공", 200, undefined, "unknown"],
  ])("%s → %s", async (_name, status, body, kind) => {
    const fetch = answer(status, body);
    expect((await createWord(NEW)).kind).toBe(kind);
    // 어떤 경우에도 스스로 다시 보내지 않는다.
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test("연결이 끊기면 저장 여부를 모른다고 본다", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("network")));
    expect(await updateWord("D-00-001", { memo: "x" })).toEqual({ kind: "unknown" });
  });
});

describe("불러오기", () => {
  test("마지막으로 받은 것과 같으면 본문을 읽지 않는다", async () => {
    const body = { words: [WORD], skipped: { missing_id: 0, rows: [] } };
    const fetch = answer(200, body, { etag: '"a"' });
    expect(await loadWords(null)).toEqual({ kind: "ok", etag: '"a"', body });
    expect(await loadWords('"a"')).toEqual({ kind: "same" });
    expect(fetch).toHaveBeenLastCalledWith(
      "/api/words",
      expect.objectContaining({ cache: "no-store", headers: { "if-none-match": '"a"' } }),
    );
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 304 })));
    expect(await loadWords('"a"')).toEqual({ kind: "same" });
  });
  test("로그인 만료, 오류, 끊김을 구분한다", async () => {
    answer(401, { error: "x" });
    expect(await loadWords(null)).toEqual({ kind: "signed_out" });
    answer(502, { error: "시트를 찾을 수 없어요." });
    expect(await loadWords(null)).toEqual({ kind: "error", message: "시트를 찾을 수 없어요." });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("network")));
    expect((await loadWords(null)).kind).toBe("offline");
  });
});

test("저장 여부를 모를 때 새로 생긴 같은 단어만 저장된 것으로 본다", () => {
  const sent = { ...NEW, word: " made up ", memo: "가\r\n나" };
  const created = { ...WORD, memo: "가\n나" };
  expect(findCreated([created], new Set(), sent)).toBe(created);
  expect(findCreated([created], new Set(["D-00-001"]), sent)).toBeUndefined();
  expect(findCreated([{ ...created, meaning: "다른 뜻" }], new Set(), sent)).toBeUndefined();
  expect(findCreated([{ ...created, book: "A" }], new Set(), sent)).toBeUndefined();
});

test("고친 값이 모두 들어갔는지 본다", () => {
  expect(hasValues(WORD, { meaning: "지어낸 ", archived: false })).toBe(true);
  expect(hasValues(WORD, { meaning: "지어낸", archived: true })).toBe(false);
});
