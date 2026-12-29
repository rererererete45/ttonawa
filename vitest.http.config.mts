import { defineConfig } from "vitest/config";
import base from "./vitest.config.mts";

// 빌드한 앱을 가짜 설정으로 띄워 확인한다. `npm run build` 다음에 실행한다.
export default defineConfig({
  resolve: base.resolve,
  test: {
    environment: "node",
    include: ["tests/http/**/*.test.ts"],
    hookTimeout: 30_000,
  },
});
