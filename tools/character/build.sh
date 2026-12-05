#!/usr/bin/env bash
# Rebuild public/models/dev-engineer.glb from scratch, using only free,
# open-source tools (no accounts, credits or paid services).
#
#   ./tools/character/build.sh
#
# Needs Node 20+ and internet access on first run (~50 MB character data,
# cached afterwards). Versions are pinned so the output is reproducible.
set -euo pipefail
cd "$(dirname "$0")"

ARA="ara3d@0.22.0"                 # Ara 3D Gen CLI, MIT — https://ara3dgen.com
GLTF="@gltf-transform/cli@4.5.1"   # glTF-Transform, MIT — https://gltf-transform.dev
OUT="${OUT:-../../public/models/dev-engineer.glb}"
CLIPS="idle,walk,run,jump_start,jump_air,jump_land,sit_down,sit_idle,stand_up,talk,talk_gestures,wave,look_around,texting,phone_call"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

# If Ara's first-run data download stalls on a slow connection, fetch it
# yourself and point ARA3D_DATA at the unzipped "assets" folder:
#   https://github.com/olatunde85/3d-gen/releases/download/cli-data/ara3d-data-6c7a972d46ba.zip
#   sha256 6c7a972d46bae145e777a236746a2a87e51b50fd2c4ee616048c416079500217
echo "1/2 Generating the character with Ara 3D Gen…"
# ARA_CMD / GLTF_CMD let you use already-installed copies instead of npx.
${ARA_CMD:-npx -y $ARA} export --params dev-engineer.params.json --animations "$CLIPS" --formats glb --out "$WORK"

echo "2/2 Optimising for the web (dedup, prune, resample, 2K WebP textures, meshopt)…"
# Deliberately not `gltf-transform optimize`: its simplify/join steps can
# damage skinning, morph targets and material names.
read -r -a G <<< "${GLTF_CMD:-npx -y $GLTF}"
"${G[@]}" dedup    "$WORK/dev-engineer.glb" "$WORK/a.glb"
"${G[@]}" prune    "$WORK/a.glb" "$WORK/b.glb"
"${G[@]}" resample "$WORK/b.glb" "$WORK/c.glb"
"${G[@]}" resize   "$WORK/c.glb" "$WORK/d.glb" --width 2048 --height 2048
"${G[@]}" webp     "$WORK/d.glb" "$WORK/e.glb" --quality 88
"${G[@]}" meshopt  "$WORK/e.glb" "$OUT" --level medium

ls -lh "$OUT"
echo "Done. Run the test suite (npm test) to verify clips, morphs and rendering."
