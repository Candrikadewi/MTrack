import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Vendored AI-agent tooling (skills, agents) — not application source.
    ".claude/**",
    // CAMP Lite build output (includes minified SheetJS).
    "lite/dist/**",
    // Office Scripts run in Excel (ExcelScript globals), not in this app.
    "powerapps/**",
  ]),
]);

export default eslintConfig;
