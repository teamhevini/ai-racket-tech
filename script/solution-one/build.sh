#!/bin/sh
# Rebuilds the Solution 1 web models from the Blender file: script/solution-one/build.sh ["/path/to/Solution 1 3D"]
# Needs Blender 5+ (set BLENDER if it lives elsewhere) and network for npx. The app itself needs neither.
set -e
HERE=$(cd "$(dirname "$0")" && pwd); SRC=${1:-"$HOME/Documents/01 Hevini Sporting/Product/Solution 1 3D"}
BLENDER=${BLENDER:-/Volumes/Blender/Blender.app/Contents/MacOS/Blender}; RAW=${RAW:-$(mktemp -d)}; DEST="$HERE/../../client/src/assets/solution-one"
mkdir -p "$DEST"
"$BLENDER" -b "$SRC/Solution 1 - white overgrip.blend" --python-exit-code 1 -P "$HERE/export.py" -- "$RAW" "$SRC/decals" | grep -E "tris|quads|saved|Error|line"
for m in racket grip-white grip-leather; do
  npx -y @gltf-transform/cli@4.2.0 optimize "$RAW/$m.glb" "$DEST/$m.glb" --compress meshopt --prune-attributes false --simplify false --join false --flatten false --instance false --palette false
done
cp "$RAW"/*.webp "$DEST/"
ls -l "$DEST"
