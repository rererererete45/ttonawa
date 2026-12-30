import { jsonWithEtag, ownerOnly, privateJson, readJsonObject } from "@/lib/http";
import { getSheetsClient } from "@/lib/store";
import { loadAllWords } from "@/lib/store/word-books";
import { createWord } from "@/lib/store/words";
import { readNewWord } from "@/lib/words/input";
import type { WordsResponse } from "@/lib/words/rules";

/** 전체 단어. 읽지 못한 행은 빼고 skipped로 알린다. */
export function GET(request: Request): Promise<Response> {
  return ownerOnly(async () => {
    const { words, missingId, problems } = await loadAllWords(getSheetsClient());
    const body: WordsResponse = { words, skipped: { missing_id: missingId, rows: problems } };
    return jsonWithEtag(request, body);
  });
}

/** 내 단어장(D책)에 단어를 추가한다. */
export function POST(request: Request): Promise<Response> {
  return ownerOnly(async () => {
    const input = readNewWord(await readJsonObject(request));
    return privateJson({ word: await createWord(getSheetsClient(), input) }, 201);
  });
}
