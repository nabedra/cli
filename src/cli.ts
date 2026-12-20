#!/usr/bin/env node
import { parseArgs } from "node:util";

const help = `Nabedra CLI · developer preview

  nabedra deploy --dry-run --project NAME --app NAME [--public]
                 [--source auto|dockerfile|image] [--port N] [--replicas N]
  nabedra lake list [--cursor CURSOR]
  nabedra balance
  nabedra usage [--cursor CURSOR]

Set NABEDRA_TOKEN and NABEDRA_ORG_ID. Add --json for machine-readable output.
Usage covers the current UTC month. Lists return one page and a nextCursor.
Deployment plans do not upload source, reserve names or start workloads.`;

function numeric(value: string | undefined, fallback: number, max: number) {
  if (value === undefined) return fallback;
  if (!/^[1-9][0-9]*$/.test(value) || Number(value) > max)
    throw new Error(`Expected an integer between 1 and ${max}.`);
  return Number(value);
}

function requestFor(args: string[]) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      "dry-run": { type: "boolean" },
      json: { type: "boolean" },
      public: { type: "boolean" },
      project: { type: "string" },
      app: { type: "string" },
      port: { type: "string" },
      replicas: { type: "string" },
      source: { type: "string" },
      cursor: { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help || !args.length) return;
  const command = positionals.join(" ");
  const options = Object.keys(values).filter((key) => key !== "json");
  if (command === "deploy") {
    if (!values["dry-run"])
      throw new Error("Deployments require --dry-run in this preview.");
    if (!values.project || !values.app || values.cursor !== undefined)
      throw new Error("Supply --project and --app. See nabedra --help.");
    const source = values.source ?? "auto";
    if (!["auto", "dockerfile", "image"].includes(source))
      throw new Error("Choose --source auto, dockerfile or image.");
    return {
      path: "v1.apps.plan",
      input: {
        project: values.project,
        name: values.app,
        source:
          source === "auto"
            ? "Source"
            : source === "image"
              ? "Image"
              : "Dockerfile",
        port: numeric(values.port, 8080, 65535),
        replicas: numeric(values.replicas, 1, 20),
        public: values.public ?? false,
      },
    };
  }
  if (options.some((key) => key !== "cursor" || command === "balance"))
    throw new Error("Unsupported option for this command. See nabedra --help.");
  if (command === "lake list")
    return { path: "v1.lake.list", input: { cursor: values.cursor } };
  if (command === "balance") return { path: "v1.billing.balance", input: {} };
  if (command === "usage") {
    const now = new Date();
    const start = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
    );
    return {
      path: "v1.billing.usage",
      input: {
        from: start.toISOString(),
        to: now.toISOString(),
        cursor: values.cursor,
      },
    };
  }
  throw new Error("Unknown command. See nabedra --help.");
}

async function main(args: string[]) {
  const request = requestFor(args);
  if (!request) return console.log(help);
  const {
    NABEDRA_ORG_ID: orgId,
    NABEDRA_TOKEN: token,
    NABEDRA_API_ORIGIN: override,
  } = process.env;
  if (!orgId || !token)
    throw new Error("Set NABEDRA_ORG_ID and NABEDRA_TOKEN.");
  const origin = override ?? "https://nabedra.com";
  if (
    origin !== "https://nabedra.com" &&
    !/^http:\/\/(localhost|127\.0\.0\.1):\d{1,5}$/.test(origin)
  )
    throw new Error("Use https://nabedra.com or a local development server.");
  const url = new URL("/api/trpc/" + request.path, origin);
  url.searchParams.set("input", JSON.stringify({ orgId, ...request.input }));
  const response = await fetch(url, {
    headers: { Authorization: "Bearer " + token, Accept: "application/json" },
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  }).catch(() => {
    throw new Error("Could not reach the Nabedra API.");
  });
  if (!response.ok)
    throw new Error(`Nabedra API returned HTTP ${response.status}.`);
  const body = (await response.json()) as { result?: { data?: unknown } };
  if (body?.result?.data === undefined)
    throw new Error("Unexpected API response.");
  console.log(
    JSON.stringify(body.result.data, null, args.includes("--json") ? 0 : 2),
  );
}

const args = process.argv.slice(2);
main(args).catch((error: unknown) => {
  const message =
    error instanceof Error &&
    !(error instanceof TypeError || error instanceof SyntaxError)
      ? error.message
      : "Invalid arguments or API response. See nabedra --help.";
  console.error(
    args.includes("--json") ? JSON.stringify({ error: message }) : message,
  );
  process.exitCode = 1;
});
