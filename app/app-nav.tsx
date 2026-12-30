"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { languageOfPath } from "@/lib/languages";
import { travel } from "@/lib/motion";
import { LanguageSwitch } from "./language";
import { currentPlace, placesOf } from "./places";

/** 좁은 화면에서는 아래쪽 탭, 넓은 화면에서는 왼쪽 메뉴다 (명세서 10장). */
export function AppNav() {
  const pathname = usePathname() ?? "";
  const here = currentPlace(pathname);
  const router = useRouter();
  return (
    <nav className="app-nav" aria-label="메뉴">
      <b className="wide-only">슬쩍</b>
      <LanguageSwitch className="wide-only" />
      {placesOf(languageOfPath(pathname)).map(({ href, label, icon, solid, cut, wideOnly }) => (
        <Link
          key={href}
          href={href}
          // 화면의 틀에는 단어나 기록이 없다. 미리 받아 두면 누르자마자 바뀐다.
          prefetch
          // 상세를 보다가 그 메뉴를 누르면 목록으로 돌아간다. 다른 메뉴로는 바로 바뀐다.
          onNavigate={(event) => {
            if (travel(href, () => router.push(href))) event.preventDefault();
          }}
          className={wideOnly ? "wide-only" : undefined}
          aria-current={href === here ? "page" : undefined}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path className="outline" d={icon} />
            <path className="solid" d={solid} />
            {cut && <path className="solid cut" d={cut} />}
          </svg>
          {label}
        </Link>
      ))}
    </nav>
  );
}
