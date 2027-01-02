#!/usr/bin/env bash

# Enable strict mode
# http://redsymbol.net/articles/unofficial-bash-strict-mode/
set -euo pipefail
IFS=$'\n\t'


SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PACKAGE_DIR="$SCRIPT_DIR/.."
BUILD_DIR="$PACKAGE_DIR/dist"
STASH_DIR="$PACKAGE_DIR/stash/ui/v2.5"

# Ensure build directory exists
mkdir -p "$BUILD_DIR"

# Compile TypeScript in stash/ui/v2.5
{
    cd "$STASH_DIR"
    MARKERS_PLUGIN="src/components/ScenePlayer/markers.ts"
    ORIGINAL_MARKERS_PLUGIN="$(mktemp)"
    cp "$MARKERS_PLUGIN" "$ORIGINAL_MARKERS_PLUGIN"
    # Put Stash's own files back even if tsc fails, or the stash/ checkout is left modified. markers.ts is put back from
    # a copy rather than git, to keep any edits being made to it
    restore_stash_files() {
        git -C "$STASH_DIR" restore src/components/ScenePlayer/util.ts src/components/ScenePlayer/vrmode.ts
        cp "$ORIGINAL_MARKERS_PLUGIN" "$STASH_DIR/$MARKERS_PLUGIN"
        rm -f "$ORIGINAL_MARKERS_PLUGIN"
    }
    trap restore_stash_files EXIT

    cp "$PACKAGE_DIR/patches/scene-player-utils.ts" src/components/ScenePlayer/util.ts
    cp "$PACKAGE_DIR/patches/scene-player-vrmode.ts" src/components/ScenePlayer/vrmode.ts

    # Make the markers plugin's private members protected, so it can be subclassed. Replaced here rather than with a
    # patch, which would conflict whenever Stash changed the code around any of them
    if ! grep -qE '^  private ' "$ORIGINAL_MARKERS_PLUGIN"; then
        echo "No private members found in $MARKERS_PLUGIN: has Stash changed it? See docs/stash-ui-package.md" >&2
        exit 1
    fi
    sed -E 's/^  private /  protected /' "$ORIGINAL_MARKERS_PLUGIN" > "$MARKERS_PLUGIN"

    pnpm exec tsc --outDir "$BUILD_DIR" --noEmit false --declaration true --rootDir "."
};

# Run tsc-alias to replace path aliases and copy in CSS + custom declaration files
{
    cd "$SCRIPT_DIR/.."
    yarn run tsc-alias --project "$STASH_DIR/tsconfig.json" --outDir "$BUILD_DIR"
    # Some files import CSS files so we need to copy those over too. For example:
    # packages/stash-ui/stash/ui/v2.5/src/components/ScenePlayer/markers.ts
    yarn run copyfiles --soft --up 3 "stash/ui/v2.5/src/**/*.css" "stash/ui/v2.5/src/**/*.d.ts" "$BUILD_DIR"
};
