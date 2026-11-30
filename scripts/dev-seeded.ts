/**
 * The dev server, pointed at a real Stash seeded with mock-stash's fixtures (the same data the tests use):
 *
 *   yarn dev:seeded [version] [--port <port>] [--with-plugin] [--reset | --fresh]
 *
 * Starts (or creates) the seeded Stash with `yarn stash:dev`, passing on its arguments, then runs `yarn dev` with
 * STASH_ADDRESS set to it. That overrides packages/tv-ui/.env's, whose other settings still apply.
 *
 * @see docs/testing-mock-stash.md § "A seeded Stash to develop against"
 */
import { spawnSync } from "node:child_process";
import { STASH_DEV_DEFAULT_PORT } from "../packages/mock-stash/scripts/stash-dev-defaults";

const args = process.argv.slice(2);
if (args.includes("--stop")) {
  console.error("To stop the seeded Stash, run `yarn stash:dev --stop`");
  process.exit(2);
}
const portIndex = args.indexOf("--port");
const port = portIndex === -1 ? STASH_DEV_DEFAULT_PORT : Number(args[portIndex + 1]);

function yarn(yarnArgs: string[], env: NodeJS.ProcessEnv = process.env) {
  const { status } = spawnSync("yarn", yarnArgs, { stdio: "inherit", env });
  if (status !== 0) process.exit(status ?? 1);
}

yarn(["stash:dev", ...args]);
yarn(["dev"], { ...process.env, STASH_ADDRESS: `http://127.0.0.1:${port}` });
