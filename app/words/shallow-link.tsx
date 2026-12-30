"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { travel } from "@/lib/motion";

/**
 * 단어장 안에서 옮길 때는 주소만 바꾼다. 필요한 것을 이미 다 받아서 서버에 묻지 않아도 되고,
 * 인터넷이 끊겨도 검색하던 목록이 그대로 남는다. 어떤 화면을 보일지는 words-panes.tsx가 주소로 정한다.
 */
export function openInWords(path: string): void {
  const go = () => window.history.pushState(null, "", path);
  if (!travel(path, go)) go();
}

export function ShallowLink({ href, ...props }: ComponentProps<typeof Link> & { href: string }) {
  return (
    <Link
      {...props}
      href={href}
      prefetch={false}
      onNavigate={(event) => {
        event.preventDefault();
        openInWords(href);
      }}
    />
  );
}
