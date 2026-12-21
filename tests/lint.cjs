// Isolated toolchain keeps the hospital app dependency graph unchanged.
const quality = require("node:module").createRequire(
  require("node:path").resolve(".qa/quality/package.json"),
);
const { ESLint } = quality("eslint");
const parser = quality("@typescript-eslint/parser");
const lint = new ESLint({
  overrideConfigFile: true,
  overrideConfig: [
    {
      files: ["**/*.{ts,tsx,mjs,cjs}"],
      languageOptions: {
        parser,
        parserOptions: { ecmaFeatures: { jsx: true } },
      },
      rules: {
        "no-debugger": "error",
        "no-dupe-keys": "error",
        "no-duplicate-case": "error",
        "no-fallthrough": "error",
        "no-unreachable": "error",
        "no-unsafe-finally": "error",
        "no-self-assign": "error",
        "no-constant-binary-expression": "error",
        "no-eval": "error",
        "no-empty-pattern": "error",
        "no-async-promise-executor": "error",
      },
    },
  ],
});
(async () => {
  const results = await lint.lintFiles([
    "apps/api/src",
    "apps/api/prisma/seed.ts",
    "apps/web/src",
    "packages/shared/src",
    "tests/*.{mjs,cjs}",
  ]);
  console.log((await lint.loadFormatter("stylish")).format(results));
  console.log("ESLint files checked", results.length);
  if (results.some((r) => r.errorCount)) process.exitCode = 1;
})();
