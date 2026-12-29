import { randomUUID } from "node:crypto";
import { createSerwistRoute } from "@serwist/turbopack";

/**
 * 빌드할 때 app/sw.ts를 묶어 `/serwist/sw.js` 하나로 만든다. 로그인하지 않아도 열리는 파일이라
 * 미리 저장할 목록에는 이미 열려 있는 `/_next/static/`의 파일만 넣고, 소스맵은 만들지 않는다.
 */
export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } = createSerwistRoute({
  swSrc: "app/sw.ts",
  useNativeEsbuild: true,
  globPatterns: [".next/static/**/*"],
  globIgnores: ["**/*.map"],
  esbuildOptions: {
    sourcemap: false,
    define: { "self.__APP_VERSION": JSON.stringify(randomUUID()) },
  },
});
