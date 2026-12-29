"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const PLACES: { href: string; label: string; wideOnly?: true }[] = [
  { href: "/", label: "오늘" },
  { href: "/quiz", label: "시험" },
  { href: "/words", label: "단어장" },
  { href: "/stats", label: "기록" },
  // 좁은 화면에서는 탭이 4개다. 설정은 오늘 화면에서 들어간다.
  { href: "/settings", label: "설정", wideOnly: true },
];

/** 좁은 화면에서는 아래쪽 탭, 넓은 화면에서는 왼쪽 메뉴다 (명세서 10장). */
export function AppNav() {
  const pathname = usePathname();
  return (
    <nav className="app-nav" aria-label="메뉴">
      {PLACES.map(({ href, label, wideOnly }) => {
        const inside = href === "/" ? pathname === "/" : pathname?.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            className={wideOnly ? "wide-only" : undefined}
            aria-current={inside ? "page" : undefined}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
