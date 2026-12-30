import { isAddedName } from "@/lib/added";
import { ownerOnly, privateJson, readJsonObject } from "@/lib/http";
import { getSheetsClient, StoreError } from "@/lib/store";
import { findAddedBook } from "@/lib/store/word-books";
import { updateWord } from "@/lib/store/words";
import { readWordChanges } from "@/lib/words/input";
import { parseWordId } from "@/lib/words/rules";

function readId(id: string): string {
  try {
    return decodeURIComponent(id).normalize("NFC");
  } catch {
    return id;
  }
}

/** 단어를 고치거나 보관한다. 키와 책, Day, 번호는 바꿀 수 없다. */
export function PATCH(
  request: Request,
  { params }: RouteContext<"/api/words/[id]">,
): Promise<Response> {
  return ownerOnly(async () => {
    const { id } = await params;
    // 한글이 든 번호는 주소에 적힌 그대로 온다.
    const word_id = readId(id);
    const key = parseWordId(word_id);
    if (!key) throw new StoreError("not_found", "단어를 찾을 수 없어요.");
    const changes = readWordChanges(await readJsonObject(request), key.book);
    const client = getSheetsClient();
    const place = isAddedName(key.book) ? await findAddedBook(client, key.book) : undefined;
    return privateJson({ word: await updateWord(client, word_id, changes, undefined, place) });
  });
}
