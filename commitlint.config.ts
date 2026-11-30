import type { UserConfig } from "@commitlint/types";

export default {
  ignores: [
    (message) =>
      // Allow "wip" commits except when publishing a production release or on PR CI jobs
      // (trimmed, since git ends a message with a newline)
      process.env.GITHUB_EVENT_NAME !== "pull_request" && (message.trim() === "wip" || message.startsWith("wip:")),
  ],
  extends: ["@commitlint/config-conventional"],
} satisfies UserConfig;
