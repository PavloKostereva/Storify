import js from "@eslint/js";
import tseslint from "typescript-eslint";
import react from "eslint-plugin-react";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import prettier from "eslint-config-prettier";
import globals from "globals";

export default tseslint.config(
  // Base JavaScript recommendations
  js.configs.recommended,
  ...tseslint.configs.recommended,

  // Ignore patterns (replaces .eslintignore)
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/build/**",
      "**/*.d.ts",
      "!types/**/*.d.ts",
      "**/*.min.js",
      "**/pnpm-lock.yaml",
      "**/package-lock.json",
      "**/.env",
      "**/.env.local",
      "**/coverage/**",
    ],
  },

  // Global settings
  {
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
        ...globals.es2021,
      },
      parserOptions: {
        ecmaVersion: 2021,
        sourceType: "module",
        ecmaFeatures: {
          jsx: true,
        },
      },
    },
    plugins: {
      react,
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    settings: {
      react: {
        version: "detect",
      },
    },
    rules: {
      // TypeScript rules
      "@typescript-eslint/no-unused-vars": [
        "warn",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
        },
      ],
      "@typescript-eslint/no-explicit-any": "warn",

      // React rules
      ...react.configs.recommended.rules,
      ...react.configs["jsx-runtime"].rules,
      "react/prop-types": "off", // Using TypeScript for prop validation
      "react/react-in-jsx-scope": "off", // Not needed in React 17+
      "react/no-unescaped-entities": "warn", // Allow unescaped entities with warning
      "react-hooks/rules-of-hooks": "warn", // Changed to warn for gradual migration
      "react-hooks/exhaustive-deps": "warn",
      "react-refresh/only-export-components": [
        "warn",
        { allowConstantExport: true },
      ],

      // General code quality
      "no-console": ["warn", { allow: ["warn", "error"] }],
      "no-debugger": "warn",
      "prefer-const": "warn",
      "no-var": "error",
      "no-empty": ["error", { allowEmptyCatch: true }],
      "@typescript-eslint/no-unused-expressions": "warn", // Allow unused expressions with warning
      "@typescript-eslint/no-empty-object-type": "warn", // Allow empty interfaces with warning
      "no-useless-escape": "warn", // Allow useless escapes with warning
      "@typescript-eslint/ban-ts-comment": "warn", // Allow ts-ignore with warning
      "react/no-unknown-property": ["warn", { ignore: ["cmdk-input-wrapper"] }], // Allow custom properties
    },
  },

  // Client-specific config
  {
    files: ["client/**/*.{ts,tsx}"],
    rules: {
      // More strict rules for client code
    },
  },

  // Server-specific config
  {
    files: ["server/**/*.{ts,tsx}", "server/**/*.js"],
    rules: {
      // Allow console in server code
      "no-console": "off",
      // Allow require() in server code (common in Node.js)
      "@typescript-eslint/no-require-imports": "off",
    },
  },

  // Test files
  {
    files: ["**/*.{test,spec}.{ts,tsx}"],
    rules: {
      "no-console": "off",
    },
  },

  // Config files
  {
    files: ["*.config.{js,ts}", "vite.config.*", "tailwind.config.*"],
    rules: {
      "no-console": "off",
      "@typescript-eslint/no-require-imports": "off",
    },
  },

  // Scripts files
  {
    files: ["scripts/**/*.{js,ts}", "scripts/**/*.js"],
    rules: {
      "no-console": "off",
      "@typescript-eslint/no-require-imports": "off",
      "@typescript-eslint/no-unused-vars": [
        "warn",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
        },
      ],
    },
  },

  // Netlify edge functions
  {
    files: ["netlify/**/*.{ts,tsx}"],
    rules: {
      "no-console": "off",
      "@typescript-eslint/no-require-imports": "off",
      "@typescript-eslint/no-unused-vars": [
        "warn",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
        },
      ],
    },
  },

  // Prettier integration (must be last)
  prettier,
);
