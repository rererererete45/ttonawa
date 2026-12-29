"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** 만든 화면만 넣는다. 기록은 화면이 생길 때 더한다. */
const PLACES = [
  { href: "/", label: "홈" },
  { href: "/quiz", label: "시험" },
  { href: "/words", label: "단어장" },
];

/** 좁은 화면에서는 아래쪽 탭, 넓은 화면에서는 왼쪽 메뉴다 (명세서 10장). */
export function AppNav() {
  const pathname = usePathname();
  return (
    <nav className="app-nav" aria-label="메뉴">
      {PLACES.map(({ href, label }) => {
        const inside = href === "/" ? pathname === "/" : pathname?.startsWith(href);
        return (
          <Link key={href} href={href} aria-current={inside ? "page" : undefined}>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
