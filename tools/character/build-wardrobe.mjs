// Build the customisation assets in public/models/wardrobe/ from
// tools/character/wardrobe.json, using only free tools:
//   - Ara 3D Gen generates each variant from the base params with only the
//     outfit / hair / skin / eyes changed (so all share the same skeleton)
//   - glTF-Transform keeps just the part we need and optimises it
//   - sharp converts the skin/eye textures to WebP
//
//   npm install          (dev dependencies: glTF-Transform, sharp)
//   node tools/character/build-wardrobe.mjs
//
// ARA_CMD / GLTF_CMD can point at already-installed CLIs (default: npx).
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import sharp from 'sharp';

const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, '../../public/models/wardrobe');
const base = JSON.parse(readFileSync(join(here, 'dev-engineer.params.json'), 'utf8'));
const W = JSON.parse(readFileSync(join(here, 'wardrobe.json'), 'utf8'));
const ARA = (process.env.ARA_CMD || 'npx -y ara3d@0.22.0').split(' ');
const GLTF = (process.env.GLTF_CMD || 'npx -y @gltf-transform/cli@4.5.1').split(' ');
const work = mkdtempSync(join(tmpdir(), 'devlife-wardrobe-'));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
mkdirSync(join(OUT, 'textures'), { recursive: true });

const run = (cmd, args) => execFileSync(cmd[0], [...cmd.slice(1), ...args], { stdio: ['ignore', 'ignore', 'inherit'] });

/** Export a variant of the base character (no animations: they come from the base GLB). */
function exportVariant(name, change) {
  const params = { ...base.params, ...change, name };
  // keep the base sneakers style: shoes change the skeleton, colours are tinted at runtime
  params.garmentStyles = { ...(base.params.garmentStyles || {}), ...(change.garmentStyles || {}) };
  const file = join(work, `${name}.json`);
  writeFileSync(file, JSON.stringify({ kind: 'ara-character', version: 1, params }));
  run(ARA, ['export', '--params', file, '--no-animations', '--formats', 'glb', '--out', work]);
  return join(work, `${name}.glb`);
}

/** Keep only primitives whose material name passes `keep`, then optimise like the base model. */
async function keepParts(src, dst, keep) {
  const doc = await io.read(src);
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      if (!keep(prim.getMaterial()?.getName() || '')) { mesh.removePrimitive(prim); prim.dispose(); }
    }
  }
  await doc.transform(prune());
  const tmp = join(work, 'part.glb');
  await io.write(tmp, doc);
  run(GLTF, ['resize', tmp, join(work, 'r.glb'), '--width', '2048', '--height', '2048']);
  run(GLTF, ['webp', join(work, 'r.glb'), join(work, 'w.glb'), '--quality', '88']);
  run(GLTF, ['meshopt', join(work, 'w.glb'), dst, '--level', 'medium']);
}

/** Pull a material's base-colour image out of a GLB and save it as WebP. */
async function extractTexture(src, materialName, dst, size) {
  const doc = await io.read(src);
  const mat = doc.getRoot().listMaterials().find((m) => m.getName() === materialName);
  const img = mat?.getBaseColorTexture()?.getImage();
  if (!img) throw new Error(`${src}: no ${materialName} texture`);
  await sharp(Buffer.from(img)).resize(size, size, { fit: 'inside' }).webp({ quality: 88 }).toFile(dst);
}

for (const o of W.outfits.filter((o) => !o.base)) {
  console.log(`outfit  ${o.id}`);
  const glb = exportVariant(`outfit-${o.id}`, o.params);
  // body + clothes + shoes; hair and the phone prop come from the base model
  await keepParts(glb, join(OUT, `outfit-${o.id}.glb`), (m) => m !== 'Hair' && !/^Phone/.test(m));
}
for (const h of W.hair.filter((h) => !h.base)) {
  console.log(`hair    ${h.id}`);
  const glb = exportVariant(`hair-${h.id}`, { hair: h.id });
  await keepParts(glb, join(OUT, `hair-${h.id}.glb`), (m) => m === 'Hair');
}
const n = Math.max(W.skins.length, W.eyes.length);
for (let i = 0; i < n; i++) {
  const skin = W.skins[i % W.skins.length], eyes = W.eyes[i % W.eyes.length];
  console.log(`texture skin ${skin.id} / eyes ${eyes.id}`);
  const glb = exportVariant(`tex-${i}`, { skin: skin.id, eyes: eyes.id });
  if (i < W.skins.length) await extractTexture(glb, 'Skin', join(OUT, 'textures', `skin-${skin.id}.webp`), 2048);
  if (i < W.eyes.length) await extractTexture(glb, 'Eyes', join(OUT, 'textures', `eyes-${eyes.id}.webp`), 1024);
}
writeFileSync(join(OUT, 'wardrobe.json'), JSON.stringify(W, null, 2));
rmSync(work, { recursive: true, force: true });
console.log(`Done -> ${OUT}`);
