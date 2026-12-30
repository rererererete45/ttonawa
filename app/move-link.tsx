"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ComponentProps } from "react";
import { travel, type Move } from "@/lib/motion";

/**
 * 화면이 움직이며 바뀌는 링크. 상세와 설정은 저절로 옆에서 들어오고, 다른 움직임은 move로 정한다.
 * until은 움직이기 전에 새 화면에 있어야 하는 것이다.
 */
export function MoveLink({ href, move, until, ...props }: ComponentProps<typeof Link> & { href: string; move?: Move; until?: string }) {
  const router = useRouter();
  return (
    <Link
      {...props}
      href={href}
      onNavigate={(event) => {
        if (travel(href, () => router.push(href), move, until)) event.preventDefault();
      }}
    />
  );
}
