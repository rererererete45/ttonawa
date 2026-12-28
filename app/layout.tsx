import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "@fontsource/atkinson-hyperlegible/latin-400.css";
import "@fontsource/atkinson-hyperlegible/latin-700.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "또나와",
  description: "틀린 단어는 또 나온다. 개인용 토익 단어 앱",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  // 카메라 구멍과 제스처 영역까지 바탕을 채우고, 내용은 CSS에서 피한다.
  viewportFit: "cover",
  // 휴대폰 키보드가 올라오면 화면을 줄여 저장 버튼이 가려지지 않게 한다.
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f7fa" },
    { media: "(prefers-color-scheme: dark)", color: "#12161f" },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
