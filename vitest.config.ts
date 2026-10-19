import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@client": path.resolve(import.meta.dirname, "client"), "@": path.resolve(import.meta.dirname, "src"), "server-only": path.resolve(import.meta.dirname, "tests/helpers/server-only-stub.ts") } },
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],
    environment: "node",
    // The registration timing floor is covered by tests/unit/privacy-timing.test.ts and E2E (400 ms).
    env: { TZ: "UTC", REGISTRATION_MIN_RESPONSE_MS: "0" },
  },
});
