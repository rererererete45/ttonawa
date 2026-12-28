import "server-only";
import { createHash } from "node:crypto";
import type { Owner } from "./verify";

/**
 * 기기에 둔 기록이 어느 계정의 것인지 가르는 표시. 이메일을 화면이나 기기에 두지 않으려고 지문만 쓴다.
 * AUTH_SECRET을 바꿔도 같아야 못 올린 기록이 주인을 잃지 않으므로 비밀값을 섞지 않는다.
 */
export function accountOf({ email }: Owner): string {
  return createHash("sha256")
    .update(`ttonawa:${email.trim().toLowerCase()}`)
    .digest("base64url")
    .slice(0, 22);
}
