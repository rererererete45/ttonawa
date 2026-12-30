"use client";

import { Trouble } from "@/app/trouble";

/**
 * 메뉴는 그대로 두고 화면만 바꿔 보인다. 다른 메뉴로는 갈 수 있다.
 * 화면은 기기에 있는 것으로 그리므로, 서버에 다시 묻는 retry 대신 인터넷 없이도 되는 reset을 쓴다.
 */
export default function OwnerError({ error, reset }: { error: unknown; reset: () => void }) {
  return <Trouble error={error} retry={reset} />;
}
