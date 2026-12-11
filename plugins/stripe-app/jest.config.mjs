import UIExtensionsConfig from "@stripe/ui-extension-tools/jest.config.ui-extension.mjs";

export default {
  ...UIExtensionsConfig,
  transform: {
    ...UIExtensionsConfig.transform,
    "^.+\\.[tj]sx?$": ["ts-jest", { tsconfig: { module: "commonjs" } }],
  },
  transformIgnorePatterns: ["/node_modules/(?!(@stripe/ui-extension-sdk|@remote-ui)/)"],
  collectCoverageFrom: ["src/**/*.{ts,tsx}", "!src/**/*.d.ts"],
  coverageThreshold: {
    global: { statements: 100, branches: 100, functions: 100, lines: 100 },
  },
};
