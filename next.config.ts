import { randomUUID } from "node:crypto";
import { withSerwist } from "@serwist/turbopack";
import type { NextConfig } from "next";

// 화면과 서비스 워커가 같은 빌드인지 가리는 이름. 빌드하는 프로세스가 여럿이어도 같은 값을 쓴다.
const APP_VERSION = (process.env.TTONAWA_APP_VERSION ??= randomUUID());

const nextConfig: NextConfig = {
  // next dev가 AGENTS.md를 자동으로 만들지 않게 한다.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    // 미리 받은 화면을 쓰는 시간(초). 화면의 틀뿐이라 앱을 켜 둔 동안 그대로 써도 된다.
    staleTimes: { static: 60 * 60 },
  },
  poweredByHeader: false,
  env: { APP_VERSION },
};

export default withSerwist(nextConfig);
