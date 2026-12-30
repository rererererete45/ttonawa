/**
 * 로그인하지 않아도 열리는 파일 전부 (명세서 12장). 앱을 설치하고 오프라인을 준비하려면
 * 브라우저가 로그인 쿠키 없이 받을 수 있어야 한다. 단어, 이메일, 기록은 넣지 않는다.
 * 폴더나 앞부분으로 열지 않도록 정확한 경로만 하나씩 적는다.
 */
export const PUBLIC_FILES: readonly string[] = [
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/maskable-512.png",
  "/icons/shortcut-words.png",
  "/icons/shortcut-practice.png",
  "/icons/shortcut-listen.png",
  "/icons/shortcut-wrong.png",
  "/screens/today.png",
  "/screens/quiz.png",
  "/screens/stats.png",
  "/screens/today-wide.png",
  "/serwist/sw.js",
];
