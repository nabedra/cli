# Nabedra CLI

A TypeScript command-line client for the Nabedra API. This developer preview supports Container Apps deployments and read-only Lake and billing requests. Distribution through npm is pending.

## Run from source

Use Node.js 22 or newer and npm.

```sh
npm ci
npm test
node dist/cli.js --help
```

Set `NABEDRA_ORG_ID` and inject `NABEDRA_TOKEN` through your environment or secret manager. Use an organization API key with the minimum required scopes. The default origin is https://nabedra.com. To test against a local API, set `NABEDRA_API_ORIGIN=http://localhost:3000` and use a development token.

```sh
node dist/cli.js deploy --dry-run --project commerce --app storefront --public --port 3000
node dist/cli.js lake list --json
node dist/cli.js balance
node dist/cli.js usage --json
```

Deployment previews and Lake listings require `deployments:read`. Billing reads require `billing:read`. Usage covers the current UTC month. For another page pass the returned `nextCursor` as `--cursor` to usage or lake list.

The Container Apps preview requires a server with the v1.apps.plan procedure. The plan describes the intended build method, replicas and candidate hostname. The command sends metadata only. It never uploads source, starts a build, reserves a hostname or provisions resources. Unsupported server versions may return HTTP 404.

## Container Apps

Use a server with the Container Apps pilot enabled. An organization owner or admin pairs an existing cluster from the console. The connector must allow the target repository and any public host. Grant `apps:read` for queries and `apps:write` for changes. These scopes are independent.

```sh
node dist/cli.js apps clusters
node dist/cli.js apps list --project commerce --limit 20
node dist/cli.js apps status --project commerce --app storefront
node dist/cli.js apps operation --operation-id "$OPERATION_ID"
node dist/cli.js apps usage --project commerce --day 2026-12-01
```

Pass the returned `cursor` to `apps list --cursor` with the same project to continue. Apps usage reports unbilled daily totals in UTC. Omit the day for all recorded days.

### Make a production change

Every write requires `--confirm`. Choose one deployment source. Set `IMAGE` to an approved registry reference ending in `@sha256:` and 64 lowercase hex digits, without a tag. For a GitHub build, supply an authorized repository with its full 40-digit commit SHA in `COMMIT`. The server needs a configured builder for that repository.

```sh
node dist/cli.js deploy --project commerce --app storefront --image "$IMAGE" --port 3000 --replicas 2 --confirm
node dist/cli.js deploy --project commerce --app storefront --repository example/storefront --commit "$COMMIT" --port 3000 --replicas 2 --confirm
node dist/cli.js apps rollback --project commerce --app storefront --confirm
```

Each write prints its request UUID to stderr before sending. For automation, preselect a UUID with `--request-id`. If the connection drops, retry the same command with the same inputs and `--request-id`. Use a fresh ID for a new change. With `--json`, stderr contains one JSON object per event and stdout contains the API result on success.

Deployment and rollback return an `operationId`. Check it with `apps operation` until it succeeds or fails. Inspect `activeImage` and `canRollback` in `apps status`. A rollback requests the previous healthy release or retries the active release after a failure.

### Routes and domains

Each deploy defaults to port 8080 and one replica. New apps default to private access. Redeploys retain the last requested hostname unless you set `--private` or change the route. Public access needs an approved ingress. Use `--public` to request a generated name if there is no previous hostname. For `awaiting_dns`, check the assigned CNAME against the cluster ingress and run `apps domain verify` for that name.

For a custom hostname, claim it first, publish both the returned TXT and CNAME records, then verify it before deploying.

```sh
node dist/cli.js apps domain claim --project commerce --app storefront --hostname shop.example.net --confirm
node dist/cli.js apps domain verify --project commerce --app storefront --hostname shop.example.net --confirm
node dist/cli.js deploy --project commerce --app storefront --image "$IMAGE" --hostname shop.example.net --port 3000 --replicas 2 --confirm
```

## License

[MIT](LICENSE)
