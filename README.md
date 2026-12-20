# Nabedra CLI

A TypeScript command-line client for the Nabedra API. This developer preview supports read-only requests. Distribution through npm is pending.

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

## License

[MIT](LICENSE)
