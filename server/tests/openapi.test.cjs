const { execFileSync } = require("node:child_process");
const { openapi } = require("../dist/docs/openapi");

test("OpenAPI document is valid and uses bearer authentication on protected endpoints", async () => {
  // Run the validator in Node directly because its ESM dependency cannot be
  // loaded through Jest's CommonJS VM on Node 22.
  execFileSync(process.execPath, ["-e",
    "require('@apidevtools/swagger-parser').validate(JSON.parse(JSON.stringify(require('./dist/docs/openapi').openapi))).catch(e=>{console.error(e);process.exitCode=1})"
  ], { cwd: require("node:path").resolve(__dirname, ".."), stdio: "pipe" });
  expect(openapi.paths["/api/auth/login"].post.security).toEqual([]);
  expect(openapi.paths["/api/auth/refresh"].post.security).toEqual([{ refreshCookie: [] }]);
  expect(openapi.paths["/api/workspaces"].get.security).toEqual([{ bearerAuth: [] }]);
  expect(Object.values(openapi.paths).reduce((sum, path) => sum + Object.keys(path).length, 0)).toBe(49);
});
