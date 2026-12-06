#!/usr/bin/env bash
# Build the NPC women (public/models/people/*.glb) from the character files in
# tools/character/people/, with the same free pipeline as the player:
# Ara 3D Gen (MIT, MakeHuman CC0 data) + glTF-Transform. Local only, no accounts.
#
#   ./tools/character/build-people.sh            # all of them
#   ./tools/character/build-people.sh ananya-hr  # one
#
# If Ara's first-run data download stalls, fetch the data zip yourself (see
# build.sh) and point ARA3D_DATA at the unzipped folder.
set -euo pipefail
cd "$(dirname "$0")"

ARA="ara3d@0.22.0"
GLTF="@gltf-transform/cli@4.5.1"
OUTDIR="${OUTDIR:-../../public/models/people}"
# NPCs don't run or jump: fewer clips, smaller files.
CLIPS="idle,walk,sit_down,sit_idle,stand_up,talk,talk_gestures,wave,look_around,texting,phone_call"
mkdir -p "$OUTDIR"
read -r -a G <<< "${GLTF_CMD:-npx -y $GLTF}"

names=("$@")
if [ ${#names[@]} -eq 0 ]; then for f in people/*.params.json; do names+=("$(basename "$f" .params.json)"); done; fi

for name in "${names[@]}"; do
  WORK="$(mktemp -d)"
  echo "== $name: generating with Ara 3D Gen…"
  ${ARA_CMD:-npx -y $ARA} export --params "people/$name.params.json" --animations "$CLIPS" --formats glb --out "$WORK"
  src="$(ls "$WORK"/*.glb | head -1)"
  echo "== $name: optimising (dedup, prune, resample, 1K WebP, meshopt)…"
  "${G[@]}" dedup    "$src" "$WORK/a.glb"
  "${G[@]}" prune    "$WORK/a.glb" "$WORK/b.glb"
  "${G[@]}" resample "$WORK/b.glb" "$WORK/c.glb"
  "${G[@]}" resize   "$WORK/c.glb" "$WORK/d.glb" --width 1024 --height 1024
  "${G[@]}" webp     "$WORK/d.glb" "$WORK/e.glb" --quality 85
  "${G[@]}" meshopt  "$WORK/e.glb" "$OUTDIR/$name.glb" --level medium
  ls -lh "$OUTDIR/$name.glb"
  rm -rf "$WORK"
done
