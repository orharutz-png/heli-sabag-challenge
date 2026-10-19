import next from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

/**
 * Client layer boundary (client/**): may import the template ONLY via @/platform (server)
 * or @/platform/client (client components). No server modules, no client.config (it contains
 * locked day content), no Node APIs, no env access.
 */
const clientLayerBoundary = {
  files: ["client/**/*.{ts,tsx}"],
  rules: {
    "no-restricted-imports": [
      "error",
      {
        patterns: [
          {
            group: ["@/*", "!@/platform", "!@/platform/client", "!@/platform/types"],
            message: "Client layer code may import the template only via @/platform or @/platform/client.",
          },
          { group: ["**/src/*", "**/src/**"], message: "Use @/platform instead of reaching into src/." },
          { group: ["**/client.config", "**/client.config.*", "**/config/demos/*"], message: "Landing pages receive public data via LandingProps; client.config contains locked content." },
          { group: ["node:*", "fs", "fs/*", "path", "child_process", "server-only", "next/headers", "next/server"], message: "Not allowed in the client layer." },
        ],
      },
    ],
    "no-restricted-globals": ["error", { name: "process", message: "No env access in the client layer." }],
    "no-restricted-syntax": [
      "error",
      { selector: "CallExpression[callee.name='fetch']", message: "The client layer must not call APIs; registration goes through <Registration />." },
      { selector: "MemberExpression[object.name='process']", message: "No env access in the client layer." },
    ],
  },
};

const config = [
  ...next,
  ...nextTs,
  {
    ignores: [".next/**", "node_modules/**", "test-results/**", "playwright-report/**", "next-env.d.ts", ".data/**"],
  },
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  clientLayerBoundary,
];
export default config;
