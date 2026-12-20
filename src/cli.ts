#!/usr/bin/env node
import { randomUUID } from "node:crypto";
import { parseArgs } from "node:util";

const help = `Nabedra CLI · developer preview

  nabedra deploy --dry-run --project NAME --app NAME [--public]
                 [--source auto|dockerfile|image] [--port N] [--replicas N]
  nabedra deploy --confirm --project NAME --app NAME
                 (--image IMAGE@sha256:DIGEST | --repository OWNER/REPO --commit SHA)
                 [--public | --private | --hostname HOST] [--port N] [--replicas N]
  nabedra apps clusters
  nabedra apps list [--project NAME] [--cursor CURSOR] [--limit N]
  nabedra apps status --project NAME --app NAME
  nabedra apps operation --operation-id UUID
  nabedra apps rollback --confirm --project NAME --app NAME
  nabedra apps domain claim|verify --confirm --project NAME --app NAME --hostname HOST
  nabedra apps usage --project NAME [--day YYYY-MM-DD]
  nabedra lake list [--cursor CURSOR]
  nabedra balance
  nabedra usage [--cursor CURSOR]

Set NABEDRA_TOKEN and NABEDRA_ORG_ID. Add --json for compact output.
--dry-run sends metadata only. --confirm writes to production.
Retry an identical write with --request-id UUID from stderr.
Check apps operation for rollout status. Apps usage is unbilled.
Billing usage covers the current UTC month.`;

function numeric(value: string | undefined, fallback: number, max: number) {
  if (value === undefined) return fallback;
  if (!/^[1-9][0-9]*$/.test(value) || Number(value) > max)
    throw new Error(`Expected an integer between 1 and ${max}.`);
  return Number(value);
}

type RequestSpec = {
  path: string;
  input: Record<string, unknown>;
  requestId?: string;
};
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function requestFor(args: string[]): RequestSpec | undefined {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      "dry-run": { type: "boolean" },
      confirm: { type: "boolean" },
      "request-id": { type: "string" },
      "operation-id": { type: "string" },
      json: { type: "boolean" },
      public: { type: "boolean" },
      private: { type: "boolean" },
      project: { type: "string" },
      app: { type: "string" },
      port: { type: "string" },
      replicas: { type: "string" },
      source: { type: "string" },
      image: { type: "string" },
      repository: { type: "string" },
      commit: { type: "string" },
      hostname: { type: "string" },
      day: { type: "string" },
      cursor: { type: "string" },
      limit: { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help || !args.length) return;
  const command = positionals.join(" ");
  const {
    project,
    app: name,
    cursor,
    hostname,
    image,
    repository,
    commit,
  } = values;
  function allow(...keys: (keyof typeof values)[]) {
    const allowed = new Set<string>(["json", ...keys]);
    if (Object.keys(values).some((key) => !allowed.has(key)))
      throw new Error(
        "Unsupported option for this command. See nabedra --help.",
      );
  }
  function app() {
    if (!project || !name) throw new Error("Supply --project and --app.");
    return { project, name };
  }
  function write(action: string, input: RequestSpec["input"]) {
    if (!values.confirm)
      throw new Error("Production writes require --confirm.");
    const requestId = values["request-id"] ?? randomUUID();
    if (!uuid.test(requestId))
      throw new Error("Supply a UUID for --request-id.");
    return {
      path: "v1.apps." + action,
      input: { ...input, requestId },
      requestId,
    };
  }

  if (command === "deploy" || command === "apps deploy") {
    if (!values["dry-run"] && !values.confirm)
      throw new Error(
        "Deployments require --dry-run for a preview or --confirm for production.",
      );
    const spec = {
      ...app(),
      port: numeric(values.port, 8080, 65535),
      replicas: numeric(values.replicas, 1, 20),
    };
    if (values["dry-run"]) {
      allow(
        "dry-run",
        "project",
        "app",
        "port",
        "replicas",
        "public",
        "source",
      );
      const source = values.source ?? "auto";
      if (!["auto", "dockerfile", "image"].includes(source))
        throw new Error("Choose --source auto, dockerfile or image.");
      return {
        path: "v1.apps.plan",
        input: {
          ...spec,
          source:
            source === "auto"
              ? "Source"
              : source === "image"
                ? "Image"
                : "Dockerfile",
          public: values.public ?? false,
        },
      };
    }
    allow(
      "confirm",
      "request-id",
      "project",
      "app",
      "port",
      "replicas",
      "public",
      "private",
      "hostname",
      "image",
      "repository",
      "commit",
    );
    if (image !== undefined) {
      if (
        repository !== undefined ||
        commit !== undefined ||
        !/^[a-z0-9][a-z0-9.-]*(?::[1-9]\d{0,4})?(?:\/[a-z0-9]+(?:[._-]+[a-z0-9]+)*)+@sha256:[a-f0-9]{64}$/.test(
          image,
        )
      )
        throw new Error(
          "Use --image with a registry path and SHA-256 digest, without a tag or GitHub source.",
        );
    } else if (
      !repository ||
      !/^[a-zA-Z0-9][a-zA-Z0-9-]*\/[a-zA-Z0-9_][a-zA-Z0-9_.-]*$/.test(
        repository,
      ) ||
      !commit ||
      !/^[a-f0-9]{40}$/i.test(commit)
    ) {
      throw new Error(
        "Supply --image with a digest or --repository OWNER/REPO and --commit with 40 hexadecimal digits.",
      );
    }
    if (
      Number(!!values.public) +
        Number(!!values.private) +
        Number(hostname !== undefined) >
        1 ||
      hostname === ""
    )
      throw new Error("Choose one of --public, --private or --hostname HOST.");
    return write("deploy", {
      ...spec,
      image,
      repository,
      commit,
      hostname,
      public: values.private ? false : values.public,
    });
  }
  if (command === "apps clusters") {
    allow();
    return { path: "v1.apps.clusters", input: {} };
  }
  if (command === "apps list") {
    allow("project", "cursor", "limit");
    return {
      path: "v1.apps.list",
      input: { project, cursor, limit: numeric(values.limit, 50, 100) },
    };
  }
  if (command === "apps status") {
    allow("project", "app");
    return { path: "v1.apps.status", input: app() };
  }
  if (command === "apps operation") {
    allow("operation-id");
    const operationId = values["operation-id"];
    if (!operationId || !uuid.test(operationId))
      throw new Error("Supply --operation-id with the operation UUID.");
    return { path: "v1.apps.operation", input: { operationId } };
  }
  if (command === "apps rollback") {
    allow("project", "app", "confirm", "request-id");
    return write("rollback", app());
  }
  if (command === "apps domain claim" || command === "apps domain verify") {
    allow("project", "app", "hostname", "confirm", "request-id");
    if (!hostname) throw new Error("Supply --hostname.");
    return write(
      command === "apps domain claim" ? "claimDomain" : "verifyDomain",
      { ...app(), hostname },
    );
  }
  if (command === "apps usage") {
    allow("project", "day");
    if (!project) throw new Error("Supply --project.");
    return { path: "v1.apps.usage", input: { project, day: values.day } };
  }
  if (command === "balance") {
    allow();
    return { path: "v1.billing.balance", input: {} };
  }
  allow("cursor");
  if (command === "lake list")
    return { path: "v1.lake.list", input: { cursor } };
  if (command === "usage") {
    const now = new Date();
    const start = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
    );
    return {
      path: "v1.billing.usage",
      input: { from: start.toISOString(), to: now.toISOString(), cursor },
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
  const input = JSON.stringify({ orgId, ...request.input });
  const json = args.includes("--json");
  const { requestId } = request;
  if (requestId)
    console.error(
      json
        ? JSON.stringify({ requestId })
        : "Request ID for retries: " + requestId,
    );
  else url.searchParams.set("input", input);
  const response = await fetch(url, {
    method: requestId ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + token,
      Accept: "application/json",
      ...(requestId ? { "Content-Type": "application/json" } : {}),
    },
    body: requestId ? input : undefined,
    redirect: "error",
    signal: AbortSignal.timeout(
      request.path === "v1.apps.deploy" ? 135000 : 15000,
    ),
  }).catch(() => {
    throw new Error("Could not reach the Nabedra API.");
  });
  const body = (await response.json().catch(() => null)) as {
    result?: { data?: unknown };
    error?: { message?: unknown; data?: { reason?: unknown } };
  } | null;
  if (!response.ok || body?.error) {
    const message = body?.error?.message;
    const detail =
      body?.error?.data?.reason &&
      typeof message === "string" &&
      /^[ -~]{1,256}$/.test(message) &&
      !message.includes(token)
        ? " " + message
        : "";
    throw new Error(`Nabedra API returned HTTP ${response.status}.${detail}`);
  }
  if (body?.result?.data === undefined)
    throw new Error("Unexpected API response.");
  console.log(JSON.stringify(body.result.data, null, json ? 0 : 2));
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
