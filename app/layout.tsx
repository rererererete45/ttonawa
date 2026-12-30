import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "@fontsource-variable/atkinson-hyperlegible-next/index.css";
import "./globals.css";
import "./motion.css";
import { ExitNote } from "./exit-note";
import { ServiceWorkerProvider } from "./service-worker";

export const metadata: Metadata = {
  title: "슬쩍",
  description: "잊을 만하면 슬쩍, 나만의 토익 단어장",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  // 카메라 구멍과 제스처 영역까지 바탕을 채우고, 내용은 CSS에서 피한다.
  viewportFit: "cover",
  // 휴대폰 키보드가 올라오면 화면을 줄여 저장 버튼이 가려지지 않게 한다.
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f1f3f8" },
    { media: "(prefers-color-scheme: dark)", color: "#0d0e11" },
  ],
};

/**
 * 앱을 열면 마지막에 공부하던 언어로 간다. 화면을 그리기 전에 옮겨야 다른 언어가 번쩍이지 않는다.
 * 이름은 app/language.tsx의 LAST_LANGUAGE와 같다.
 */
const REOPEN = `try{if(location.pathname==="/"&&localStorage.getItem("ttonawa.language")==="ja")location.replace("/ja")}catch{}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body>
        <script dangerouslySetInnerHTML={{ __html: REOPEN }} />
        <ServiceWorkerProvider>{children}</ServiceWorkerProvider>
        <ExitNote />
      </body>
    </html>
  );
}
