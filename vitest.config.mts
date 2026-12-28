import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL(".", import.meta.url)),
      // server-only는 react-server 조건 밖에서 import하면 오류를 던진다.
      // 테스트에서만 패키지에 들어 있는 빈 모듈로 바꾼다.
      "server-only": fileURLToPath(
        new URL("./node_modules/server-only/empty.js", import.meta.url),
      ),
    },
  },
  test: {
    environment: "node",
    include: ["{app,lib}/**/*.test.{ts,tsx}"],
  },
});
