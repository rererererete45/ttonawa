// 영어와 일본어를 가르는 규칙. 화면은 주소로, 기록은 단어의 번호로 가른다.

export type Language = "en" | "ja";

export const LANGUAGES: readonly { key: Language; name: string; home: string }[] = [
  { key: "en", name: "영어", home: "/" },
  { key: "ja", name: "일본어", home: "/ja" },
];

export const languageOfPath = (pathname: string): Language =>
  pathname === "/ja" || pathname.startsWith("/ja/") ? "ja" : "en";

/** 단어, 실전 문제, 듣기의 번호 가운데 `J-`로 시작하는 것만 일본어다. */
export const languageOfId = (id: string): Language => (id.startsWith("J-") ? "ja" : "en");

/** 다른 언어의 같은 자리. 그 언어에 없는 화면이면 처음 화면이다. */
export function counterpart(pathname: string, to: Language): string {
  const { home } = LANGUAGES.find(({ key }) => key === to)!;
  const here = languageOfPath(pathname) === "ja" ? pathname.slice(3) || "/" : pathname;
  const [, section] = /^\/(quiz|words|stats|settings)(?:\/|$)/.exec(here) ?? [];
  if (!section || here.startsWith("/quiz/")) return home;
  return to === "ja" ? `/ja/${section}` : `/${section}`;
}
