import { jsonWithEtag, ownerOnly } from "@/lib/http";
import type { QuestionsResponse } from "@/lib/practice/rules";
import { getSheetsClient } from "@/lib/store";
import { loadQuestionTable } from "@/lib/store/questions";

/** 실전 문제 전체. 탭이 없으면 ready가 false다. */
export function GET(request: Request): Promise<Response> {
  return ownerOnly(async () => {
    const table = await loadQuestionTable(getSheetsClient());
    const body: QuestionsResponse = {
      questions: table?.questions ?? [],
      skipped: table?.skipped ?? [],
      ready: table !== null,
    };
    return jsonWithEtag(request, body);
  });
}
