import { defineConfig } from "vitest/config";

export default defineConfig({
  // Files run one at a time: the live folder-watcher test is timing-sensitive.
  test: { include: ["tests/**/*.test.ts"], testTimeout: 60000, fileParallelism: false },
});
