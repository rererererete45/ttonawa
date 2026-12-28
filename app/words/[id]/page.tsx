import type { Metadata } from "next";
import { requireOwner } from "@/lib/auth/owner";
import { WordScreen } from "./word-screen";

export const metadata: Metadata = { title: "단어 | 또나와" };

export default async function WordPage({ params }: PageProps<"/words/[id]">) {
  await requireOwner();
  const { id } = await params;
  return <WordScreen key={id} id={id} />;
}
