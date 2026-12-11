import js from "@eslint/js";
import prettier from "eslint-config-prettier/flat";
import globals from "globals";

export default [
  js.configs.recommended,
  {
    rules: {
      camelcase: ["error", { properties: "never" }],
      "no-empty": ["error", { allowEmptyCatch: true }],
      "no-return-assign": ["error", "always"],
      "no-shadow": "error",
      "one-var": ["error", "never"],
    },
  },
  {
    files: ["app.js", "{core,data,features,ui}/**/*.js"],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ["sw.js"],
    languageOptions: { globals: globals.serviceworker, sourceType: "script" },
  },
  {
    files: ["eslint.config.js", "{data,scripts}/**/*.mjs"],
    languageOptions: { globals: globals.nodeBuiltin },
  },
  prettier,
];
