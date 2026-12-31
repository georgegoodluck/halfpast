import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["tests/**/*.test.ts"],
    globalSetup: "tests/setup.ts",
    env: { APP_SECRET: "test-secret-test-secret-test-secret", APP_URL: "https://halfpast.test" },
    // Every test makes its own business, but message sending looks at the whole database.
    fileParallelism: false,
  },
});
