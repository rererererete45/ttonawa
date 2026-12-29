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
    background_color: "#e9ecf1",
    theme_color: "#e9ecf1",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // 아이콘을 길게 누르면 나온다 (명세서 10.1).
    shortcuts: [
      {
        name: "오늘의 추천",
        url: "/quiz?scope=today",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "오답노트",
        url: "/quiz?scope=wrong",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
    ],
  };
}
