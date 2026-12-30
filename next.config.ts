import { randomUUID } from "node:crypto";
import { withSerwist } from "@serwist/turbopack";
import type { NextConfig } from "next";

// 화면과 서비스 워커가 같은 빌드인지 가리는 이름. 빌드하는 프로세스가 여럿이어도 같은 값을 쓴다.
const APP_VERSION = (process.env.TTONAWA_APP_VERSION ??= randomUUID());

// 설정 화면에 적는 버전. 문제를 알릴 때 어느 코드인지 알 수 있다.
const APP_BUILD = [
  new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" }).replaceAll("-", "."),
  process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7),
].filter(Boolean).join(" ");

/**
 * 이 앱은 자기 서버의 것만 쓴다. 다른 곳의 글, 그림, 코드를 부르지도, 기록을 보내지도, 다른 사이트의 틀 안에
 * 들어가지도 못하게 브라우저에 알린다. Next가 화면에 넣는 짧은 코드와 진행 막대의 길이 때문에 inline은 허락한다.
 */
const CONTENT_SECURITY = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "production" ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  // 받은 음원은 기기에 두고 blob으로 튼다.
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const HEADERS = [
  { key: "Content-Security-Policy", value: CONTENT_SECURITY },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
];

const nextConfig: NextConfig = {
  // next dev가 AGENTS.md를 자동으로 만들지 않게 한다.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    // 미리 받은 화면을 쓰는 시간(초). 화면의 틀뿐이라 앱을 켜 둔 동안 그대로 써도 된다.
    staleTimes: { static: 60 * 60 },
  },
  poweredByHeader: false,
  // 기억의 모양을 맞추는 도구는 기계어로 된 파일이라 묶지 않고 그대로 부른다 (lib/store/memory.ts).
  serverExternalPackages: ["@open-spaced-repetition/binding"],
  env: { APP_VERSION, APP_BUILD },
  headers: () => Promise.resolve([{ source: "/:path*", headers: HEADERS }]),
};

export default withSerwist(nextConfig);
