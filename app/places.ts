// 메뉴에 있는 곳과, 지금 어디에 있는지 정하는 규칙 (명세서 10.1)

import type { Language } from "@/lib/languages";

export interface Place {
  href: string;
  label: string;
  /** 24칸짜리 선 그림. 이름을 옆에 함께 적으므로 읽어 주지 않는다. */
  icon: string;
  /** 지금 보고 있을 때의 채운 그림. cut은 그 위에 비워 두는 선이다. */
  solid: string;
  cut?: string;
  wideOnly?: true;
}

/** 톱니바퀴 대신 iOS의 조절 막대 */
export const SETTINGS_ICON =
  "M4 8h9M19 8h1M13 8a3 3 0 1 0 6 0a3 3 0 1 0-6 0M4 16h1M11 16h9M5 16a3 3 0 1 0 6 0a3 3 0 1 0-6 0";
/** 채워도 막대가 보이게 선 대신 얇은 네모로 그렸다. */
const SETTINGS_SOLID =
  "M3 7v2h10.2V7zM18.6 7v2H21V7zM12.6 8a3.4 3.4 0 1 0 6.8 0a3.4 3.4 0 1 0-6.8 0M3 15v2h2.4v-2zM10.8 15v2H21v-2zM4.6 16a3.4 3.4 0 1 0 6.8 0a3.4 3.4 0 1 0-6.8 0";
const HOUSE = "M3.5 11.3a1.7 1.7 0 0 1 .6-1.3l6.8-5.8a1.7 1.7 0 0 1 2.2 0L19.9 10a1.7 1.7 0 0 1 .6 1.3V19a1.7 1.7 0 0 1-1.7 1.7H15.2V15.5a1 1 0 0 0-1-1h-4.4a1 1 0 0 0-1 1v5.2H5.2A1.7 1.7 0 0 1 3.5 19z";
const FRONT_CARD = "M5.5 8.5h9a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z";
const SHEET = "M7 3.5h10a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2z";
const CHECKS = "M8.3 9l1.2 1.2 2-2.3M14.3 9.2h1.5M8.3 15l1.2 1.2 2-2.3M14.3 15.2h1.5";
const CUPS = "M5 14h1.3A1.2 1.2 0 0 1 7.5 15.2v3.6A1.2 1.2 0 0 1 6.3 20H5.5a2 2 0 0 1-2-2v-2.5A1.5 1.5 0 0 1 5 14zM19 14h-1.3a1.2 1.2 0 0 0-1.2 1.2v3.6a1.2 1.2 0 0 0 1.2 1.2h.8a2 2 0 0 0 2-2v-2.5A1.5 1.5 0 0 0 19 14z";
const PAGES = "M11.1 6.3C9.2 4.9 6.6 4.3 4.2 4.6a.9.9 0 0 0-.8.9v12.2a.9.9 0 0 0 1 .9c2.3-.2 4.7.3 6.7 1.6zM12.9 6.3c1.9-1.4 4.5-2 6.9-1.7a.9.9 0 0 1 .8.9v12.2a.9.9 0 0 1-1 .9c-2.3-.2-4.7.3-6.7 1.6z";
const BARS = "M4.5 13.5h2a1 1 0 0 1 1 1V19a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1v-4.5a1 1 0 0 1 1-1zM11 4h2a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM17.5 9h2a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z";

export const PLACES: readonly Place[] = [
  { href: "/", label: "오늘", icon: HOUSE, solid: HOUSE },
  // 겹쳐 놓은 단어 카드
  {
    href: "/quiz", label: "단어 시험",
    icon: `${FRONT_CARD}M8 5.5a2 2 0 0 1 2-2h8.5a2 2 0 0 1 2 2v7.5a2 2 0 0 1-1.2 1.8`,
    solid: `${FRONT_CARD}M7.8 6.7a3.2 3.2 0 0 1 3.2-3.2h6.3a3.2 3.2 0 0 1 3.2 3.2v4.8a3.2 3.2 0 0 1-2.2 3v-4a3.8 3.8 0 0 0-3.8-3.8z`,
  },
  // 답을 고르는 문제지
  { href: "/quiz/practice", label: "실전 문제", icon: `${SHEET}${CHECKS}`, solid: SHEET, cut: CHECKS },
  {
    href: "/listen", label: "듣기",
    icon: `${CUPS}M3.5 16v-4a8.5 8.5 0 0 1 17 0v4`,
    solid: `${CUPS}M2.6 15.5V12a9.4 9.4 0 0 1 18.8 0v3.5h-1.8V12a7.6 7.6 0 0 0-15.2 0v3.5z`,
  },
  { href: "/words", label: "단어장", icon: PAGES, solid: PAGES },
  { href: "/stats", label: "기록", icon: BARS, solid: BARS },
  // 좁은 화면에서는 탭이 6개다. 설정은 오늘 화면에서 들어간다.
  { href: "/settings", label: "설정", icon: SETTINGS_ICON, solid: SETTINGS_SOLID, wideOnly: true },
];

/** 네 칸으로 나눈 글씨 연습장 */
const GRID = "M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z";
const GRID_LINES = "M12 4v16M4 12h16";

const same = (href: string, changes: Partial<Place>): Place => ({ ...PLACES.find((place) => place.href === href)!, ...changes });

/** 일본어의 메뉴. 실전 문제와 듣기는 토익에만 있다. */
export const JAPANESE_PLACES: readonly Place[] = [
  same("/", { href: "/ja" }),
  same("/quiz", { href: "/ja/quiz", label: "일본어 시험" }),
  { href: "/ja/words", label: "단어장", icon: `${GRID}${GRID_LINES}`, solid: GRID, cut: GRID_LINES },
  same("/stats", { href: "/ja/stats" }),
  same("/settings", { href: "/ja/settings" }),
];
export const placesOf = (language: Language): readonly Place[] => (language === "ja" ? JAPANESE_PLACES : PLACES);
const ALL = [...PLACES, ...JAPANESE_PLACES];

const contains = (href: string, pathname: string): boolean =>
  pathname === href || (href !== "/" && href !== "/ja" && pathname.startsWith(`${href}/`));

/** 켜 둘 메뉴의 주소. `/quiz/practice`처럼 겹치면 더 자세한 것 하나만 켠다. */
export const currentPlace = (pathname: string): string | null =>
  ALL.filter(({ href }) => contains(href, pathname))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href ?? null;

/** 휴대폰의 아래쪽 탭으로 여는 화면인가. 여기서 뒤로 가면 지나온 화면으로 돌아가지 않고 앱을 나간다. */
export const isTab = (pathname: string): boolean =>
  ALL.some(({ href, wideOnly }) => !wideOnly && href === pathname);
