"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** icon은 24칸짜리 선 그림이다. 이름을 옆에 함께 적으므로 읽어 주지 않는다. */
const PLACES: { href: string; label: string; icon: string; wideOnly?: true }[] = [
  { href: "/", label: "오늘", icon: "M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z" },
  // 답안지의 동그라미와 줄
  { href: "/quiz", label: "시험", icon: "M4 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0M12 7h8M4 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0M12 17h8" },
  { href: "/words", label: "단어장", icon: "M12 6c-2-1.5-5-2-8-1.5v13c3-.5 6 0 8 1.5c2-1.5 5-2 8-1.5v-13C17 4 14 4.5 12 6zM12 6v13" },
  { href: "/stats", label: "기록", icon: "M5 20v-6M12 20V5M19 20v-10" },
  // 좁은 화면에서는 탭이 4개다. 설정은 오늘 화면에서 들어간다.
  { href: "/settings", label: "설정", icon: "M4 8h9M19 8h1M13 8a3 3 0 1 0 6 0a3 3 0 1 0-6 0M4 16h1M11 16h9M5 16a3 3 0 1 0 6 0a3 3 0 1 0-6 0", wideOnly: true },
];

/** 좁은 화면에서는 아래쪽 탭, 넓은 화면에서는 왼쪽 메뉴다 (명세서 10장). */
export function AppNav() {
  const pathname = usePathname();
  return (
    <nav className="app-nav" aria-label="메뉴">
      <b className="wide-only">또나와</b>
      {PLACES.map(({ href, label, icon, wideOnly }) => {
        const inside = href === "/" ? pathname === "/" : pathname?.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            className={wideOnly ? "wide-only" : undefined}
            aria-current={inside ? "page" : undefined}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={icon} />
            </svg>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
