import { jsonWithEtag, ownerOnly } from "@/lib/http";
import type { QuestionsResponse } from "@/lib/practice/rules";
import { getSheetsClient } from "@/lib/store";
import { loadAllQuestions } from "@/lib/store/questions";

/** 실전 문제 전체. 탭이 없으면 ready가 false다. */
export function GET(request: Request): Promise<Response> {
  return ownerOnly(async () => {
    const body: QuestionsResponse = await loadAllQuestions(getSheetsClient());
    return jsonWithEtag(request, body);
  });
}
