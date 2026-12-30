import type { MetadataRoute } from "next";

/**
 * 그림을 바꾸면 이 수도 올린다. 설치한 앱은 주소가 그대로면 그림이 바뀌었는지 보지 않아서,
 * 파일만 바꾸면 홈 화면에 예전 아이콘이 남는다 (Chrome 144부터).
 */
const ICON_VERSION = 2;

/** 설치할 때 쓰는 앱 정보. 로그인하지 않아도 열리므로 단어나 계정 정보를 넣지 않는다. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "슬쩍",
    short_name: "슬쩍",
    description: "잊을 만하면 슬쩍, 나만의 토익 단어장",
    lang: "ko",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f1f3f8",
    theme_color: "#f1f3f8",
    icons: [
      icon("icon-192", "192x192"),
      icon("icon-512", "512x512"),
      // 휴대폰이 제 모양대로 깎는 그림. 모서리는 네모이고, 얼굴은 깎이지 않는 가운데에 있다.
      { ...icon("maskable-512", "512x512"), purpose: "maskable" },
    ],
    categories: ["education"],
    // 설치할지 묻는 창에 보인다. 교재의 글이 아니라 지어낸 쉬운 단어로 찍었다.
    screenshots: [
      screen("today", "오늘 볼 단어"),
      screen("quiz", "틀린 단어는 슬쩍 다시"),
      screen("stats", "외운 정도와 앞으로의 복습"),
      { ...screen("today-wide", "오늘 볼 단어"), sizes: "1280x800", form_factor: "wide" },
    ],
    // 아이콘을 길게 누르면 나온다 (명세서 10.1).
    shortcuts: [
      shortcut("오늘의 추천", "/quiz?scope=today"),
      shortcut("실전 문제", "/quiz/practice"),
      shortcut("듣기", "/listen"),
      shortcut("오답노트", "/quiz?scope=wrong"),
      shortcut("일본어", "/ja"),
    ],
  };
}

const icon = (name: string, sizes: string) =>
  ({ src: `/icons/${name}.png?v=${ICON_VERSION}`, sizes, type: "image/png" }) as const;

const screen = (name: string, label: string) =>
  ({ src: `/screens/${name}.png?v=${ICON_VERSION}`, sizes: "768x1664", type: "image/png", form_factor: "narrow", label }) as const;

const shortcut = (name: string, url: string) => ({
  name, url, icons: [icon("icon-192", "192x192"), { ...icon("maskable-512", "512x512"), purpose: "maskable" as const }],
});
