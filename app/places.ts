// 메뉴에 있는 곳과, 지금 어디에 있는지 정하는 규칙 (명세서 10.1)

export interface Place {
  href: string;
  label: string;
  /** 24칸짜리 선 그림. 이름을 옆에 함께 적으므로 읽어 주지 않는다. */
  icon: string;
  wideOnly?: true;
}

export const PLACES: readonly Place[] = [
  { href: "/", label: "오늘", icon: "M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z" },
  // 겹쳐 놓은 단어 카드. 위에 고리 구멍이 있다.
  { href: "/quiz", label: "단어 시험", icon: "M4 9a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM8 4h11a1 1 0 0 1 1 1v11M9 11.5h2M7.5 15.5h5" },
  // 답안지의 동그라미와 줄
  { href: "/quiz/practice", label: "실전 문제", icon: "M4 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0M12 7h8M4 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0M12 17h8" },
  { href: "/listen", label: "듣기", icon: "M4 15v-3a8 8 0 0 1 16 0v3M4 14h2a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM20 14h-2a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1z" },
  { href: "/words", label: "단어장", icon: "M12 6c-2-1.5-5-2-8-1.5v13c3-.5 6 0 8 1.5c2-1.5 5-2 8-1.5v-13C17 4 14 4.5 12 6zM12 6v13" },
  { href: "/stats", label: "기록", icon: "M5 20v-6M12 20V5M19 20v-10" },
  // 좁은 화면에서는 탭이 6개다. 설정은 오늘 화면에서 들어간다.
  { href: "/settings", label: "설정", icon: "M4 8h9M19 8h1M13 8a3 3 0 1 0 6 0a3 3 0 1 0-6 0M4 16h1M11 16h9M5 16a3 3 0 1 0 6 0a3 3 0 1 0-6 0", wideOnly: true },
];

const contains = (href: string, pathname: string): boolean =>
  pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));

/** 켜 둘 메뉴의 주소. `/quiz/practice`처럼 겹치면 더 자세한 것 하나만 켠다. */
export const currentPlace = (pathname: string): string | null =>
  PLACES.filter(({ href }) => contains(href, pathname))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href ?? null;

/** 휴대폰의 아래쪽 탭으로 여는 화면인가. 여기서 뒤로 가면 지나온 화면으로 돌아가지 않고 앱을 나간다. */
export const isTab = (pathname: string): boolean =>
  PLACES.some(({ href, wideOnly }) => !wideOnly && href === pathname);
