import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/stress/**/*.test.ts", "tests/load/**/*.test.ts"],
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 20_000,
    server: {
      deps: {
        external: ["next"],
      },
    },
  },
});
