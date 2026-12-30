export default {
  branches: [
    "main",
    // Releases pre-releases (e.g. v3.9.0-dev.1), which only stash-plugins' develop channel offers
    { name: "develop", prerelease: "dev" },
  ],
  preset: "conventionalcommits",
  plugins: [
    [
      "@semantic-release/commit-analyzer",
      {
        preset: "conventionalcommits",
        releaseRules: [
          { breaking: true, release: "major" },
          { type: "feat", release: "minor" },
          { revert: true, release: "patch" },
          { type: "fix", release: "patch" },
          { type: "perf", release: "patch" },
          { type: "ci", release: "patch" },
          { type: "refactor", release: "patch" },
          { type: "chore", release: "patch" },
          { type: "style", release: "patch" },
          { type: "docs", scope: "in-app", release: "patch" },
          { type: "wip", release: "patch" },
          { type: "test", release: false },
          { scope: "no-release", release: false },
        ],
      },
    ],
    "@semantic-release/release-notes-generator",
    [
      "@semantic-release/github",
      {
        // Hosting the plugin zip as a release asset means GitHub tracks how many times each version is downloaded
        assets: [{ path: "dist-release/stash-tv-*.zip" }],
      },
    ],
    [
      "@semantic-release/exec",
      {
        // prepare runs (for all plugins) before publish so the zip exists by the time it's uploaded to the release
        prepareCmd:
          "if [ \"$(jq -r '.version' package.json)\" != \"${nextRelease.version}\" ]; then echo 'Error: release version mismatch' >&2; exit 1; fi; ./scripts/package-plugin.sh ${nextRelease.version}",
        successCmd: "./scripts/deploy-to-stash-plugins.sh ${nextRelease.version}",
      },
    ],
  ],
};
