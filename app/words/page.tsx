import type { Metadata } from "next";
import { requireOwner } from "@/lib/auth/owner";

export const metadata: Metadata = { title: "단어장 | 또나와" };

/** 목록은 layout에 있다. 이 안내는 넓은 화면의 오른쪽에만 보인다. */
export default async function WordsPage() {
  await requireOwner();
  return <p className="status">목록에서 단어를 고르면 여기에 보여요.</p>;
}
