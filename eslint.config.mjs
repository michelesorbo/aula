import js from "@eslint/js";
import nextPlugin from "@next/eslint-plugin-next";
import { defineConfig, globalIgnores } from "eslint/config";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig([
  // fixtures/: materiale delle lezioni, anche volutamente ostile. .github/modernize/: file di un altro strumento.
  globalIgnores(["**/node_modules/", "**/.next/", "**/next-env.d.ts", ".aula/", "fixtures/", ".github/modernize/"]),
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node } },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  // Lettori SCORM: girano nel browser, fuori dall'app web.
  { files: ["packages/core/src/scorm/modello/*.js", "packages/core/src/scorm/lettore-esterno.js"], languageOptions: { globals: globals.browser, sourceType: "script" } },
  {
    files: ["apps/web/**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks, "@next/next": nextPlugin },
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    settings: { next: { rootDir: "apps/web/" } },
    rules: {
      ...reactHooks.configs.recommended.rules,
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs["core-web-vitals"].rules,
    },
  },
]);
