import { ownerOnly, privateJson, readJsonObject } from "@/lib/http";
import { getSheetsClient, StoreError } from "@/lib/store";
import { updateWord } from "@/lib/store/words";
import { readWordChanges } from "@/lib/words/input";
import { parseWordId } from "@/lib/words/rules";

/** 단어를 고치거나 보관한다. 키와 책, Day, 번호는 바꿀 수 없다. */
export function PATCH(
  request: Request,
  { params }: RouteContext<"/api/words/[id]">,
): Promise<Response> {
  return ownerOnly(async () => {
    const { id } = await params;
    const key = parseWordId(id);
    if (!key) throw new StoreError("not_found", "단어를 찾을 수 없어요.");
    const changes = readWordChanges(await readJsonObject(request), key.book);
    return privateJson({ word: await updateWord(getSheetsClient(), id, changes) });
  });
}
