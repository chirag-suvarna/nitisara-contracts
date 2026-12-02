export default {
  plugins: ["@stryker-mutator/tap-runner"],
  mutate: [
    "src/lib/cloudflare/r2-copy.ts",
    "src/lib/config/infra-names.ts",
    "src/lib/config/sentry-check.ts",
    "src/lib/mongo/migration.ts",
    "src/lib/mongo/options.ts",
    "scripts/sentry-cli.ts",
  ],
  testRunner: "tap",
  ignorePatterns: ["/.next/**", "/.next-*/**", "/.next-review-*", "/buildpack/**", "/handover/**", "/docs/**"],
  // shortcut: skip tsconfig rewriting for these relative-import tests until Stryker supports TypeScript 7's removed parser.
  tsconfigFile: ".stryker-tsconfig.json",
  inPlace: false,
  cleanTempDir: true,
  tap: {
    testFiles: [
      "tests/unit/infra-names.test.ts",
      "tests/unit/mongo-migration.test.ts",
      "tests/unit/mongo-options.test.ts",
      "tests/unit/r2-copy.test.ts",
      "tests/unit/sentry-cli-fallback.test.ts",
    ],
    nodeArgs: ["--test-reporter=tap", "--import", "tsx"],
  },
  reporters: ["clear-text", "json"],
  jsonReporter: { fileName: ".stryker-tmp/mutation.json" },
  concurrency: 2,
};
