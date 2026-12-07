// Runs all browser test suites against a running local server.
//   npm start            (in one terminal)
//   npm test             (in another)
import { spawnSync } from 'node:child_process';
let failed = false;
for (const file of ['movement.test.mjs', 'interaction.test.mjs', 'customize.test.mjs', 'retarget.test.mjs', 'quality.test.mjs', 'tower.test.mjs', 'tower-interior.test.mjs', 'people.test.mjs', 'sound.test.mjs']) {
  console.log(`\n=== ${file} ===`);
  const r = spawnSync(process.execPath, [new URL(file, import.meta.url).pathname], { stdio: 'inherit' });
  if (r.status !== 0) failed = true;
}
process.exit(failed ? 1 : 0);
