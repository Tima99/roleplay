// =====================================================================
//  Navigation grid for NPCs.
//
//  Built once per level from that level's CollisionWorld: every cell whose
//  centre a person-sized circle can stand on is walkable. Paths are A* on
//  the 8-connected grid, then string-pulled (line of sight) into a few
//  straight segments, so NPCs walk round desks, sofas and walls without
//  hand-placed waypoints.
// =====================================================================
import * as THREE from 'three';
import { CollisionWorld } from './collision.js';

export class NavGrid {
  /**
   * @param {CollisionWorld} collision
   * @param {object} o { minX, maxX, minZ, maxZ, cell = 0.4, clearance = 0.32, y = floor height }
   */
  constructor(collision, { minX, maxX, minZ, maxZ, cell = 0.4, clearance = 0.32, y = 0, step = 0.3 }) {
    this.minX = minX; this.minZ = minZ; this.cell = cell; this.y = y;
    this.w = Math.ceil((maxX - minX) / cell); this.h = Math.ceil((maxZ - minZ) / cell);
    this.free = new Uint8Array(this.w * this.h);
    const boxes = collision.boxes.filter((b) => CollisionWorld.blocks(b.top, y, step));
    const circles = collision.circles.filter((c) => !c.dynamic && CollisionWorld.blocks(c.top, y, step));
    const r2 = clearance * clearance;
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) {
      const x = minX + (i + 0.5) * cell, z = minZ + (j + 0.5) * cell;
      let ok = true;
      for (const b of boxes) {
        if (x < b.minX - clearance || x > b.maxX + clearance || z < b.minZ - clearance || z > b.maxZ + clearance) continue;
        const cx = Math.min(Math.max(x, b.minX), b.maxX), cz = Math.min(Math.max(z, b.minZ), b.maxZ);
        if ((x - cx) ** 2 + (z - cz) ** 2 < r2) { ok = false; break; }
      }
      if (ok) for (const c of circles) {
        const m = clearance + c.r;
        if ((x - c.x) ** 2 + (z - c.z) ** 2 < m * m) { ok = false; break; }
      }
      this.free[j * this.w + i] = ok ? 1 : 0;
    }
  }

  cellOf(x, z) { return [Math.floor((x - this.minX) / this.cell), Math.floor((z - this.minZ) / this.cell)]; }
  centre(i, j) { return [this.minX + (i + 0.5) * this.cell, this.minZ + (j + 0.5) * this.cell]; }
  ok(i, j) { return i >= 0 && j >= 0 && i < this.w && j < this.h && this.free[j * this.w + i] === 1; }

  /** Nearest walkable cell to a point (spiral search). */
  nearestFree(x, z, maxRing = 12) {
    const [ci, cj] = this.cellOf(x, z);
    if (this.ok(ci, cj)) return [ci, cj];
    for (let r = 1; r <= maxRing; r++) {
      let best = null, bd = Infinity;
      for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r || !this.ok(ci + di, cj + dj)) continue;
        const [px, pz] = this.centre(ci + di, cj + dj), d = (px - x) ** 2 + (pz - z) ** 2;
        if (d < bd) { bd = d; best = [ci + di, cj + dj]; }
      }
      if (best) return best;
    }
    return null;
  }

  /** Is the straight segment a-b clear (sampled every half cell)? */
  clear(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(d / (this.cell * 0.5)));
    for (let k = 0; k <= n; k++) {
      const [i, j] = this.cellOf(ax + (bx - ax) * (k / n), az + (bz - az) * (k / n));
      if (!this.ok(i, j)) return false;
    }
    return true;
  }

  /**
   * Path from a to b as a list of THREE.Vector3 (y = level floor), or null.
   * The end point is the exact target even if it is in a blocked cell (a seat's
   * standing spot next to a chair): the last leg is walked straight.
   */
  find(ax, az, bx, bz) {
    const s = this.nearestFree(ax, az), t = this.nearestFree(bx, bz);
    if (!s || !t) return null;
    const W = this.w, N = W * this.h, start = s[1] * W + s[0], goal = t[1] * W + t[0];
    const g = new Float32Array(N).fill(Infinity), came = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
    const open = [start]; g[start] = 0;
    const hx = t[0], hz = t[1];
    const h = (i) => { const dx = Math.abs((i % W) - hx), dz = Math.abs(Math.floor(i / W) - hz); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
    const f = new Float32Array(N).fill(Infinity); f[start] = h(start);
    const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
    let found = false, guard = 0;
    while (open.length && guard++ < 40000) {
      let bi = 0; for (let k = 1; k < open.length; k++) if (f[open[k]] < f[open[bi]]) bi = k;
      const cur = open[bi]; open[bi] = open[open.length - 1]; open.pop();
      if (cur === goal) { found = true; break; }
      if (closed[cur]) continue;
      closed[cur] = 1;
      const ci = cur % W, cj = Math.floor(cur / W);
      for (const [di, dj, cost] of DIRS) {
        const ni = ci + di, nj = cj + dj;
        if (!this.ok(ni, nj)) continue;
        if (di && dj && (!this.ok(ci + di, cj) || !this.ok(ci, cj + dj))) continue;   // no corner cutting
        const n = nj * W + ni, ng = g[cur] + cost;
        if (ng < g[n]) { g[n] = ng; came[n] = cur; f[n] = ng + h(n); open.push(n); }
      }
    }
    if (!found) return null;
    const cells = [];
    for (let c = goal; c !== -1; c = came[c]) cells.push(this.centre(c % W, Math.floor(c / W)));
    cells.reverse();
    cells[0] = [ax, az];
    // string pulling
    const out = [cells[0]];
    let anchor = 0;
    for (let k = 2; k < cells.length; k++) {
      if (!this.clear(cells[anchor][0], cells[anchor][1], cells[k][0], cells[k][1])) { out.push(cells[k - 1]); anchor = k - 1; }
    }
    out.push(cells[cells.length - 1]);
    if (Math.hypot(out[out.length - 1][0] - bx, out[out.length - 1][1] - bz) > 0.05) out.push([bx, bz]);
    return out.slice(1).map(([x, z]) => new THREE.Vector3(x, this.y, z));
  }

  /** A random walkable point within `radius` of (x, z), or null. */
  randomNear(x, z, radius, rng = Math.random) {
    for (let k = 0; k < 30; k++) {
      const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * radius;
      const [i, j] = this.cellOf(x + Math.cos(a) * r, z + Math.sin(a) * r);
      if (this.ok(i, j)) { const [px, pz] = this.centre(i, j); return new THREE.Vector3(px, this.y, pz); }
    }
    return null;
  }
}
