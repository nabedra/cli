import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { test } from "node:test";
import { promisify } from "node:util";

const run = (args, origin) =>
  promisify(execFile)(process.execPath, ["dist/cli.js", ...args], {
    env: {
      ...process.env,
      NABEDRA_API_ORIGIN: origin,
      NABEDRA_TOKEN: "sample-secret",
      NABEDRA_ORG_ID: "org_sample",
    },
  });

test("help is offline and deploy always requires an explicit preview", async () => {
  assert.match((await run(["--help"])).stdout, /dry-run/);
  await assert.rejects(run(["deploy"]), /require --dry-run/);
  await assert.rejects(
    run([
      "deploy",
      "--dry-run",
      "--app",
      "api",
      "--project",
      "pilot",
      "--port",
      "65536",
    ]),
    /65535/,
  );
  await assert.rejects(
    run(["balance"], "https://example.com"),
    /local development/,
  );
});

test("read-only API contract, authorization and redirect safety", async (t) => {
  const calls = [];
  const server = createServer((req, res) => {
    calls.push(req);
    if (req.url.startsWith("/api/trpc/v1.billing.balance")) {
      res.writeHead(302, { Location: "/redirect" });
      return res.end();
    }
    res.end(JSON.stringify({ result: { data: { preview: true } } }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const origin = "http://127.0.0.1:" + server.address().port;
  const result = await run(
    [
      "deploy",
      "--dry-run",
      "--app",
      "api",
      "--project",
      "pilot",
      "--public",
      "--json",
    ],
    origin,
  );
  assert.deepEqual(JSON.parse(result.stdout), { preview: true });
  const url = new URL(calls[0].url, origin);
  assert.equal(url.pathname, "/api/trpc/v1.apps.plan");
  assert.deepEqual(JSON.parse(url.searchParams.get("input")), {
    orgId: "org_sample",
    project: "pilot",
    name: "api",
    source: "Source",
    port: 8080,
    replicas: 1,
    public: true,
  });
  await run(["lake", "list"], origin);
  await run(["usage"], origin);
  await assert.rejects(run(["balance"], origin), /Could not reach/);
  assert.equal(calls.length, 4);
  for (const call of calls) {
    assert.equal(call.method, "GET");
    assert.equal(call.headers.authorization, "Bearer sample-secret");
    assert.ok(!call.url.includes("sample-secret"));
  }
});
