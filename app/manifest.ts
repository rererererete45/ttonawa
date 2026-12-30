import type { MetadataRoute } from "next";

/** 설치할 때 쓰는 앱 정보. 로그인하지 않아도 열리므로 단어나 계정 정보를 넣지 않는다. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "또나와",
    short_name: "또나와",
    description: "틀린 단어는 또 나온다. 개인용 토익 단어 앱",
    lang: "ko",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f1f3f8",
    theme_color: "#f1f3f8",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    categories: ["education"],
    // 설치할지 묻는 창에 보인다. 교재의 글이 아니라 지어낸 쉬운 단어로 찍었다.
    screenshots: [
      screen("today", "오늘 볼 단어"),
      screen("quiz", "틀린 단어는 또 나온다"),
      screen("stats", "외운 정도와 앞으로의 복습"),
      { ...screen("today-wide", "오늘 볼 단어"), sizes: "1280x800", form_factor: "wide" },
    ],
    // 아이콘을 길게 누르면 나온다 (명세서 10.1).
    shortcuts: [
      shortcut("오늘의 추천", "/quiz?scope=today", "words"),
      shortcut("실전 문제", "/quiz/practice", "practice"),
      shortcut("듣기", "/listen", "listen"),
      shortcut("오답노트", "/quiz?scope=wrong", "wrong"),
    ],
  };
}

const screen = (name: string, label: string) =>
  ({ src: `/screens/${name}.png`, sizes: "768x1664", type: "image/png", form_factor: "narrow", label }) as const;

const shortcut = (name: string, url: string, icon: string) => ({
  name, url, icons: [{ src: `/icons/shortcut-${icon}.png`, sizes: "192x192", type: "image/png" }],
});
