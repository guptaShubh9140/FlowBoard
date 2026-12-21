module.exports = {
  testEnvironment: "node",
  testMatch: ["<rootDir>/tests/*.test.cjs"],
  testTimeout: 120000,
  coverageProvider: "v8",
  collectCoverageFrom: ["dist/**/*.js", "!dist/generated/**"],
  coverageDirectory: "coverage",
  coverageReporters: ["text-summary", "html", "lcov"],
};
