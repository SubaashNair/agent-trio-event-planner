import { createRequire } from "node:module";
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// eslint-config-next already registers the jsx-a11y plugin but turns on only a handful of its rules.
// Load the same copy it uses (no extra dependency) and turn on its full recommended set.
const require = createRequire(import.meta.url);
const jsxA11y = require(require.resolve("eslint-plugin-jsx-a11y", { paths: [require.resolve("eslint-config-next")] }));

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["**/*.{jsx,tsx}"],
    rules: {
      ...jsxA11y.configs.recommended.rules,
      // Scrollable table wrappers are focusable regions so keyboard users can scroll them.
      "jsx-a11y/no-noninteractive-tabindex": [
        "error",
        { tags: [], roles: ["tabpanel", "region"], allowExpressionValues: true },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
