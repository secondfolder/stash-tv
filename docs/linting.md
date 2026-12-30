# Linting

[Biome](https://biomejs.dev) lints every package: `yarn lint`, which CI runs too. Its rules are in `biome.json`, with our own in `biome-plugins/` (written in [GritQL](https://biomejs.dev/linter/plugins/)).

**Read this when:** `yarn lint` reports something you don't think should change, or you're adding or changing a rule.

## The rules

Biome's presets are off. Each rule is there because it catches something that has gone wrong here:

- **Reading a store without a selector** (`biome-plugins/store-selector.grit`): see [state & config](state-and-config.md) § "Reading a store: always with a selector". Add a new store's hook to its list.
- **`useImportType`** and **`noUnusedImports`**: a type's import says so, which leaves only real ones for `noImportCycles`.
- **`noImportCycles`**: modules that import each other can load in an order where one isn't ready.
- **`useHookAtTopLevel`**: no hooks after an early return. Split the component in two instead. It goes by the name, so only call something `use…` if it's a hook. It's off for mock-stash, which has no React.
- **`noUndeclaredDependencies`**: a package's `package.json` has everything it imports. ⚠️ For one stash-ui has too, use the same version range there, so there's only one copy.
- **`useExhaustiveDependencies`**: `useLatest()` and `useGetterRef()` results are known to be stable, so they needn't be listed.

⚠️ **Don't fix dependency reports automatically.** Some lists leave things out on purpose, and adding them can restart an effect, such as one that sets up the player. Decide each one, and if the list is right say why in an ignore comment.

## Files not checked for dependencies yet

The files listed in `biome.json`'s last override had dependency reports when the rule was added. When you're restructuring one, take it off the list and fix its reports. Don't add to the list.

## Ignoring a report

`// biome-ignore lint/<group>/<rule>: <why>` on the line before. The reason's required, and a comment that no longer ignores anything is reported.
