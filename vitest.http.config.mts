import { defineConfig } from "vitest/config";

// 빌드한 앱을 가짜 설정으로 띄워 확인한다. `npm run build` 다음에 실행한다.
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/http/**/*.test.ts"],
    hookTimeout: 30_000,
  },
});
