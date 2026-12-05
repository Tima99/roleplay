// =====================================================================
//  Collision world
//  The player is a vertical cylinder (a circle on the XZ plane).
//  Solids are axis-aligned boxes or vertical cylinders with a height.
//  Ground is a set of flat rectangles (roads, paths, plaza) at small,
//  distinct heights, plus the tops of "walkable" solids (benches, planters).
// =====================================================================
import * as THREE from 'three';

export class CollisionWorld {
  constructor() {
    this.boxes = [];     // { minX, maxX, minZ, maxZ, top, walkable, box3 }
    this.circles = [];   // { x, z, r, top, walkable }
    this.surfaces = [];  // { minX, maxX, minZ, maxZ, top }
    this.cameraBlockers = []; // Box3 list used for camera ray tests
    this.bounds = { minX: -Infinity, maxX: Infinity, minZ: -Infinity, maxZ: Infinity };
    this.floorY = 0; // ground height where no surface says otherwise (upper floors indoors)
  }

  /** Camera-only blocker (e.g. a ceiling): keeps the camera inside, never blocks the player. */
  addCameraBox(minX, minY, minZ, maxX, maxY, maxZ) {
    const box3 = new THREE.Box3(new THREE.Vector3(minX, minY, minZ), new THREE.Vector3(maxX, maxY, maxZ));
    this.cameraBlockers.push(box3);
    return box3;
  }

  /** Solid box. `walkable` solids can be stood on (benches, planters). */
  addBox(minX, minZ, maxX, maxZ, top, { walkable = false, blocksCamera = !walkable } = {}) {
    const box3 = new THREE.Box3(new THREE.Vector3(minX, -1, minZ), new THREE.Vector3(maxX, top, maxZ));
    const b = { minX, maxX, minZ, maxZ, top, walkable, box3 };
    this.boxes.push(b);
    if (blocksCamera) this.cameraBlockers.push(box3);
    return b; // set b.top below the feet to disable it (e.g. an open lift door)
  }

  addBoxCentered(cx, cz, w, d, top, opts) {
    this.addBox(cx - w / 2, cz - d / 2, cx + w / 2, cz + d / 2, top, opts);
  }

  /** Returns the collider; change its x/z later to move it (e.g. a rolling chair). */
  addCircle(x, z, r, top, { walkable = false } = {}) {
    const c = { x, z, r, top, walkable };
    this.circles.push(c);
    return c;
  }

  addSurface(minX, minZ, maxX, maxZ, top) {
    this.surfaces.push({ minX, maxX, minZ, maxZ, top });
  }

  setBounds(minX, minZ, maxX, maxZ) {
    this.bounds = { minX, maxX, minZ, maxZ };
  }

  /** Does a solid with top `top` block a body whose feet are at `feetY`? */
  static blocks(top, feetY, stepHeight) {
    return feetY + stepHeight < top;
  }

  /**
   * Push the circle (pos.x, pos.z, radius) out of every solid that blocks
   * it at height feetY. Mutates pos. Returns true if anything was hit.
   */
  resolve(pos, radius, feetY, stepHeight) {
    let hit = false;
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;

      for (const b of this.boxes) {
        if (!CollisionWorld.blocks(b.top, feetY, stepHeight)) continue;
        // Closest point on the rectangle to the circle centre.
        const cx = Math.min(Math.max(pos.x, b.minX), b.maxX);
        const cz = Math.min(Math.max(pos.z, b.minZ), b.maxZ);
        let dx = pos.x - cx;
        let dz = pos.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= radius * radius) continue;

        if (d2 > 1e-10) {
          const d = Math.sqrt(d2);
          const push = radius - d;
          pos.x += (dx / d) * push;
          pos.z += (dz / d) * push;
        } else {
          // Centre is inside the box: leave through the nearest face.
          const left = pos.x - b.minX, right = b.maxX - pos.x;
          const back = pos.z - b.minZ, front = b.maxZ - pos.z;
          const m = Math.min(left, right, back, front);
          if (m === left) pos.x = b.minX - radius;
          else if (m === right) pos.x = b.maxX + radius;
          else if (m === back) pos.z = b.minZ - radius;
          else pos.z = b.maxZ + radius;
        }
        moved = hit = true;
      }

      for (const c of this.circles) {
        if (!CollisionWorld.blocks(c.top, feetY, stepHeight)) continue;
        const dx = pos.x - c.x;
        const dz = pos.z - c.z;
        const minD = radius + c.r;
        const d2 = dx * dx + dz * dz;
        if (d2 >= minD * minD) continue;
        const d = Math.sqrt(d2) || 1e-5;
        pos.x = c.x + (dx / d) * minD;
        pos.z = c.z + (dz / d) * minD;
        moved = hit = true;
      }

      if (!moved) break;
    }

    const B = this.bounds;
    pos.x = Math.min(Math.max(pos.x, B.minX + radius), B.maxX - radius);
    pos.z = Math.min(Math.max(pos.z, B.minZ + radius), B.maxZ - radius);
    return hit;
  }

  /**
   * Height of the ground under the circle: highest flat surface under the
   * centre, or the top of a walkable solid the body overlaps and is (nearly)
   * above. Solids that still block don't count as ground.
   */
  groundHeight(x, z, radius, feetY, stepHeight) {
    let h = this.floorY;
    for (const s of this.surfaces) {
      if (x >= s.minX && x <= s.maxX && z >= s.minZ && z <= s.maxZ && s.top > h) h = s.top;
    }
    // Shrink the footprint a little so the character doesn't hover on edges.
    const r = radius * 0.6;
    for (const b of this.boxes) {
      if (!b.walkable || b.top <= h || CollisionWorld.blocks(b.top, feetY, stepHeight)) continue;
      if (x + r > b.minX && x - r < b.maxX && z + r > b.minZ && z - r < b.maxZ) h = b.top;
    }
    for (const c of this.circles) {
      if (!c.walkable || c.top <= h || CollisionWorld.blocks(c.top, feetY, stepHeight)) continue;
      const dx = x - c.x, dz = z - c.z, rr = c.r + r;
      if (dx * dx + dz * dz < rr * rr) h = c.top;
    }
    return h;
  }

  /**
   * Distance along a ray (origin, unit dir) to the first camera blocker,
   * or `maxDist` if nothing is hit.
   */
  raycastCamera(origin, dir, maxDist) {
    _ray.origin.copy(origin);
    _ray.direction.copy(dir);
    let best = maxDist;
    for (const box of this.cameraBlockers) {
      // Boxes containing the origin are ignored (camera pivot inside foliage etc.)
      if (box.containsPoint(origin)) continue;
      const p = _ray.intersectBox(box, _hit);
      if (p) {
        const d = p.distanceTo(origin);
        if (d < best) best = d;
      }
    }
    return best;
  }
}

const _ray = new THREE.Ray();
const _hit = new THREE.Vector3();
