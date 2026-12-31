/**
 * File: vitest.config.ts
 * Purpose: Configure Vitest for backend TypeScript tests in a Node environment.
 * Why: Ensures the test runner understands `.ts` sources after the TypeScript migration.
 */
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    // Database jobs scan shared queues. Match CI's --no-file-parallelism
    // for local database runs while keeping the unit suite parallel.
    fileParallelism: process.env.RUN_DATABASE_TESTS !== "true",
    include: ["tests/**/*.test.ts"],
    setupFiles: ["tests/setup/env.ts"],
    coverage: {
      reporter: ["text", "html"],
    },
  },
});
