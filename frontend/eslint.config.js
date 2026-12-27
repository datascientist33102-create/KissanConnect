import globals from "globals";
import react from "eslint-plugin-react";
import tseslint from "typescript-eslint";

const shared = {
  languageOptions: {
    ecmaVersion: "latest",
    sourceType: "module",
    globals: { ...globals.browser },
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
  plugins: { react },
  settings: { react: { version: "detect" } },
  rules: { "react/jsx-uses-vars": "error" },
};

export default [
  {
    ...shared,
    files: ["src/**/*.{js,jsx}", "vite.config.js"],
    rules: {
      ...shared.rules,
      "no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "no-undef": "error",
    },
  },
  ...tseslint.configs.recommended.map((config) => ({ ...config, files: ["{src,e2e}/**/*.{ts,tsx}", "*.ts"] })),
  { ...shared, files: ["src/**/*.{ts,tsx}"], languageOptions: { globals: globals.browser } },
];
