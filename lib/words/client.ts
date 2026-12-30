// 화면에서 단어 API를 부르는 곳. 무엇이 확실하고 무엇을 모르는지 나눠서 돌려준다.
import { readJson, UNREADABLE } from "@/lib/packed";
import type { NewWord, Word, WordChanges, WordsResponse } from "./rules";

const LOAD_TIMEOUT_MS = 45_000;
const SAVE_TIMEOUT_MS = 60_000;

export type LoadResult =
  /** same이면 마지막으로 받은 것과 같아 본문이 오지 않았다. */
  | { kind: "ok"; etag: string; body: WordsResponse }
  | { kind: "same" }
  | { kind: "signed_out" }
  /** 서버에 닿지 못했다. */
  | { kind: "offline"; message: string }
  | { kind: "error"; message: string };

export type SaveResult =
  | { kind: "saved"; word: Word }
  | { kind: "invalid"; fields: Record<string, string> }
  | { kind: "signed_out" }
  /** 저장되지 않은 것이 확실하다. */
  | { kind: "failed"; message: string }
  /** 저장됐는지 알 수 없다. 목록을 새로 읽어 확인하기 전에 다시 보내면 안 된다. */
  | { kind: "unknown" };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

async function readBody(response: Response): Promise<Record<string, unknown>> {
  const body: unknown = await response.json().catch(() => null);
  return isRecord(body) ? body : {};
}

export async function loadWords(knownEtag: string | null): Promise<LoadResult> {
  try {
    const response = await fetch("/api/words", {
      // 기기에 있는 것과 같으면 304만 온다. 처음 받을 때의 reload는 예전 버전의 앱이
      // 브라우저 캐시에 남긴 단어까지 지운다.
      ...(knownEtag
        ? { cache: "no-store", headers: { "if-none-match": knownEtag } }
        : { cache: "reload" }),
      signal: AbortSignal.timeout(LOAD_TIMEOUT_MS),
    });
    if (response.status === 401) return { kind: "signed_out" };
    if (response.status === 304) return { kind: "same" };
    const etag = response.headers.get("etag") ?? "";
    if (response.ok && etag && etag === knownEtag) return { kind: "same" };
    if (response.ok) {
      const body = await readJson<WordsResponse>(response);
      return body ? { kind: "ok", etag, body } : { kind: "error", message: UNREADABLE };
    }
    const { error } = await readBody(response);
    return {
      kind: "error",
      message: typeof error === "string" ? error : "서버에서 문제가 생겼어요.",
    };
  } catch {
    return { kind: "offline", message: "서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요." };
  }
}

async function save(method: "POST" | "PATCH", path: string, body: object): Promise<SaveResult> {
  let response: Response;
  let answer: Record<string, unknown>;
  try {
    response = await fetch(path, {
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(SAVE_TIMEOUT_MS),
    });
    answer = await readBody(response);
  } catch {
    // 보내다 끊겼는지 답을 받다 끊겼는지 구분할 수 없다.
    return { kind: "unknown" };
  }
  if (response.ok) {
    return isRecord(answer.word)
      ? { kind: "saved", word: answer.word as unknown as Word }
      : { kind: "unknown" };
  }
  if (response.status === 401) return { kind: "signed_out" };
  if (answer.code === "invalid_input" && isRecord(answer.fields)) {
    return { kind: "invalid", fields: answer.fields as Record<string, string> };
  }
  // 우리 서버가 이유를 알려 준 실패만 저장되지 않았다고 믿는다.
  // 이유가 없는 오류는 Vercel의 시간 초과처럼 저장한 뒤에 났을 수 있다.
  const certain =
    typeof answer.code === "string" && !["write_unknown", "internal"].includes(answer.code);
  return certain && typeof answer.error === "string"
    ? { kind: "failed", message: answer.error }
    : { kind: "unknown" };
}

export const createWord = (word: NewWord) => save("POST", "/api/words", word);
export const updateWord = (id: string, changes: WordChanges) =>
  save("PATCH", `/api/words/${encodeURIComponent(id)}`, changes);

/** 서버가 저장하기 전에 다듬는 것과 같은 모양 (lib/words/input.ts) */
const tidy = (text: string) => text.normalize("NFC").replace(/\r\n?/g, "\n").trim();

/** 시트의 단어에 보낸 값이 모두 들어 있는가 */
export function hasValues(word: Word, values: WordChanges): boolean {
  return Object.entries(values).every(([name, value]) => {
    const current = word[name as keyof WordChanges];
    return typeof value === "string" ? current === tidy(value) : current === value;
  });
}

/** 저장 여부를 모를 때, 보내기 전에 없던 내 단어 가운데 보낸 값과 같은 것을 찾는다. */
export function findCreated(
  words: readonly Word[],
  before: ReadonlySet<string>,
  values: NewWord,
): Word | undefined {
  return words.find(
    (word) => word.book === "D" && !before.has(word.word_id) && hasValues(word, values),
  );
}
