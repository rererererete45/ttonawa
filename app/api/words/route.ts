import { jsonWithEtag, ownerOnly, privateJson, readJsonObject } from "@/lib/http";
import { getSheetsClient } from "@/lib/store";
import { createWord, loadWordTable } from "@/lib/store/words";
import { readNewWord } from "@/lib/words/input";

/** 전체 단어. 읽지 못한 행은 빼고 skipped로 알린다. */
export function GET(request: Request): Promise<Response> {
  return ownerOnly(async () => {
    const { words, missingId, problems } = await loadWordTable(getSheetsClient());
    return jsonWithEtag(request, {
      words,
      skipped: { missing_id: missingId, rows: problems },
    });
  });
}

/** 내 단어장(D책)에 단어를 추가한다. */
export function POST(request: Request): Promise<Response> {
  return ownerOnly(async () => {
    const input = readNewWord(await readJsonObject(request));
    return privateJson({ word: await createWord(getSheetsClient(), input) }, 201);
  });
}
