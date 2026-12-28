import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { readOwner, type Owner } from "./verify";

/** API용. null이면 `unauthorizedResponse()`를 돌려준다. */
export async function getOwner(): Promise<Owner | null> {
  return readOwner(await cookies());
}

/** 화면용. 소유자가 아니면 로그인 화면으로 보낸다. */
export async function requireOwner(): Promise<Owner> {
  return (await getOwner()) ?? redirect("/signin");
}
