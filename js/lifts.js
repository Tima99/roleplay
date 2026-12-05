// =====================================================================
//  Lift bank.
//
//  Six lifts (A–C west, D–F east) open onto a core corridor (x ±6,
//  z -16..-4, level-local coordinates). The same lift bank is used on every
//  floor: when the player rides, the bank is moved to the destination
//  level while the doors are closed.
//
//  Going up: the destination board in the ground-floor lift lobby assigns a
//  lift (request) -> it comes down and opens -> step in -> doors close,
//  onDepart -> ride (displays count floors) -> onArrive (switch level) ->
//  doors open and stay open until the player has stepped out (or closes them)
//  -> the empty lift goes back down to G by itself.
//  Upper floors: press a lift's call button -> it comes and opens -> step in
//  -> choose any floor (or G) on the car's number panel -> ride.
//
//  Floor numbering skips 13: physical floor 13 is labelled 14, and so on.
// =====================================================================
import * as THREE from 'three';

export const CORE = { x: 6, z0: -16, z1: -4, carDepth: 2.35, wall: 0.25, doorW: 1.3, doorH: 2.4, carW: 2.2 };
const LIFT_Z = [-6.5, -10, -13.5];
const IDS = ['A', 'B', 'C', 'D', 'E', 'F'];
const SHAFT_H = 3.2;                 // corridor ceiling height on every level
const DOOR_GAP = 0;                  // leaves meet exactly: the dark rubber edges mark the join, nothing shows through

/** Physical floor index -> the number shown on panels (no 13). */
export const floorLabel = (f) => (f === 0 ? 'G' : String(f >= 13 ? f + 1 : f));
/** Number typed on a panel -> physical floor index, or null for 13. */
export const floorFromLabel = (n) => (n === 0 ? 0 : n === 13 ? null : n > 13 ? n - 1 : n);

function canvasTex(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return { canvas: c, texture: t };
}

/** The car's number panel: display, floor keys, door buttons (matches the on-screen keypad). */
function panelTexture() {
  const { canvas: c, texture } = canvasTex(160, 320), g = c.getContext('2d');
  g.fillStyle = '#b9bec4'; g.fillRect(0, 0, 160, 320);
  g.fillStyle = '#05070a'; g.fillRect(16, 16, 128, 46);
  g.fillStyle = '#ffb347'; g.font = 'bold 28px ui-monospace, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('-- ▲▼', 80, 40);
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'G', '0', 'GO'].forEach((k, i) => {
    const x = 34 + (i % 3) * 46, y = 96 + Math.floor(i / 3) * 46;
    g.fillStyle = k === 'GO' ? '#1f6f3a' : '#e8ebee'; g.beginPath(); g.arc(x, y, 18, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#7ee787'; g.lineWidth = 2; g.stroke();
    g.fillStyle = k === 'GO' ? '#fff' : '#20252b'; g.font = 'bold 17px system-ui, sans-serif'; g.fillText(k, x, y + 1);
  });
  g.fillStyle = '#5d636a'; g.fillRect(16, 282, 128, 26);
  g.fillStyle = '#fff'; g.font = 'bold 15px system-ui'; g.fillText('◀▶   ▶◀', 80, 296);
  return texture;
}

export class LiftBank {
  /** @param {number} maxFloor highest physical floor the lifts serve */
  constructor(maxFloor = 38) {
    this.maxFloor = maxFloor;
    this.group = new THREE.Group(); this.group.name = 'Lift bank';
    this.lifts = [];
    this.colliders = new Map(); // level -> [door boxes per lift]
    this.callbacks = {};
    this.currentFloor = 0;
    this.trafficTimer = 3;

    const steel = new THREE.MeshStandardMaterial({ color: 0xc4c9ce, metalness: 0.9, roughness: 0.22 });
    const steelDark = new THREE.MeshStandardMaterial({ color: 0x5d636a, metalness: 0.85, roughness: 0.35 });
    const cladding = new THREE.MeshStandardMaterial({ color: 0xd9d4ca, roughness: 0.55 });
    const shaft = new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.9 });
    const carWall = new THREE.MeshStandardMaterial({ color: 0x8a6a4a, roughness: 0.5 });
    const carFloor = new THREE.MeshStandardMaterial({ color: 0x2a2d31, roughness: 0.6 });
    const mirror = new THREE.MeshStandardMaterial({ color: 0xdfe5ea, metalness: 1, roughness: 0.05 });
    const ceilingLight = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4e0, emissiveIntensity: 1.2 });
    const copMat = new THREE.MeshStandardMaterial({ map: panelTexture(), roughness: 0.4, metalness: 0.3 });
    const seam = new THREE.MeshStandardMaterial({ color: 0x141619, roughness: 0.8 });
    this.materials = { steel };

    // ---- the lift wall (with door openings) and a closed shaft around the cars ----
    // Without these the cars are open boxes: you could see past them and out of the core.
    const z0 = CORE.z0, z1 = CORE.z1 - 0.3;           // stop short of the core's front faces
    const box = (mat, xa, xb, ya, yb, za, zb) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(xb - xa), yb - ya, Math.abs(zb - za)), mat);
      m.position.set((xa + xb) / 2, (ya + yb) / 2, (za + zb) / 2); m.receiveShadow = true;
      this.group.add(m); return m;
    };
    const sorted = [...LIFT_Z].sort((a, b) => a - b);
    for (const side of [-1, 1]) {
      const xf = side * CORE.x, xw = side * (CORE.x + CORE.wall), xBack = side * (CORE.x + CORE.wall + CORE.carDepth), xEnd = side * 9.0;
      // lift wall: piers between the doors + lintels above them, up to the ceiling
      let z = z0;
      for (const lz of sorted) { box(cladding, xf, xw, 0, SHAFT_H, z, lz - CORE.doorW / 2); z = lz + CORE.doorW / 2; }
      box(cladding, xf, xw, 0, SHAFT_H, z, z1);
      for (const lz of LIFT_Z) box(cladding, xf, xw, CORE.doorH, SHAFT_H, lz - CORE.doorW / 2, lz + CORE.doorW / 2);
      // shaft: solid between and beside the cars, behind them and over them
      const half = CORE.carW / 2 + 0.03;
      let zz = z0;
      for (const lz of sorted) { box(shaft, xw, xEnd, 0, SHAFT_H, zz, lz - half); zz = lz + half; }
      box(shaft, xw, xEnd, 0, SHAFT_H, zz, z1);
      box(shaft, xBack + side * 0.03, xEnd, 0, SHAFT_H, z0, z1);
      box(shaft, xw, xEnd, 2.73, SHAFT_H, z0, z1);
    }

    IDS.forEach((id, i) => {
      const side = i < 3 ? -1 : 1;               // -1 west wall (x = -6), +1 east wall
      const z = LIFT_Z[i % 3];
      const g = new THREE.Group();
      g.position.set(side * CORE.x, 0, z);
      g.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2; // local +Z faces the corridor, car is at local -Z
      this.group.add(g);
      // door frame (portal), proud of the lift wall
      const jambL = new THREE.Mesh(new THREE.BoxGeometry(0.12, CORE.doorH + 0.12, 0.08), steelDark); jambL.position.set(-CORE.doorW / 2 - 0.06, (CORE.doorH + 0.12) / 2, 0.04);
      const jambR = jambL.clone(); jambR.position.x = CORE.doorW / 2 + 0.06;
      const head = new THREE.Mesh(new THREE.BoxGeometry(CORE.doorW + 0.24, 0.12, 0.08), steelDark); head.position.set(0, CORE.doorH + 0.06, 0.04);
      g.add(jambL, jambR, head);
      // sliding door panels (centre-opening), set in the wall opening
      // two leaves, each with a dark rubber edge: a clear separator line between them
      const leafW = CORE.doorW / 2 - DOOR_GAP / 2;
      const panelGeo = new THREE.BoxGeometry(leafW, CORE.doorH, 0.05);
      const sealGeo = new THREE.BoxGeometry(0.016, CORE.doorH, 0.058);
      const left = new THREE.Mesh(panelGeo, steel), right = new THREE.Mesh(panelGeo, steel);
      for (const [leaf, s] of [[left, 1], [right, -1]]) {
        const seal = new THREE.Mesh(sealGeo, seam); seal.position.x = s * (leafW / 2 - 0.008); leaf.add(seal);
        const trim = new THREE.Mesh(new THREE.BoxGeometry(leafW - 0.1, 0.012, 0.054), seam); trim.position.y = -CORE.doorH / 2 + 0.25; leaf.add(trim);
        leaf.position.set(-s * (CORE.doorW / 4 + DOOR_GAP / 4), CORE.doorH / 2, -0.12);
        leaf.castShadow = true; leaf.receiveShadow = true;
      }
      // fixed centre mullion on the header so the pair reads as two doors even from afar
      const mull = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.12, 0.09), seam); mull.position.set(0, CORE.doorH + 0.06, 0.05); g.add(mull);
      g.add(left, right);
      // hall display + lantern above the door
      const disp = canvasTex(256, 96);
      const dispMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: disp.texture, emissiveIntensity: 1.1 });
      const dispMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.3), dispMat);
      dispMesh.position.set(0, CORE.doorH + 0.5, 0.01); g.add(dispMesh);
      const lanternMat = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0x3fb950, emissiveIntensity: 0 });
      const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.05, 0.03), lanternMat); lantern.position.set(0, CORE.doorH + 0.25, 0.02); g.add(lantern);
      // call button plate beside the door (the button lights when called)
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.3, 0.03), steel); plate.position.set(CORE.doorW / 2 + 0.35, 1.15, 0.015); g.add(plate);
      const callMat = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xffb347, emissiveIntensity: 0.05 });
      const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 18).rotateX(Math.PI / 2), callMat); btn.position.set(CORE.doorW / 2 + 0.35, 1.15, 0.035); g.add(btn);
      // car interior (behind the doors, local -Z)
      const d = CORE.carDepth, w = CORE.carW, h = 2.7;
      const car = new THREE.Group(); car.position.z = -CORE.wall; g.add(car);
      const floor = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, d + 0.1), carFloor); floor.position.set(0, 0.02, -d / 2 + 0.05); floor.receiveShadow = true;
      const back = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.06), mirror); back.position.set(0, h / 2, -d);
      const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.06, h, d), carWall); sideL.position.set(-w / 2, h / 2, -d / 2);
      const sideR = sideL.clone(); sideR.position.x = w / 2;
      const ceil = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), steelDark); ceil.position.set(0, h, -d / 2);
      const lamp = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.7, d * 0.6).rotateX(Math.PI / 2), ceilingLight); lamp.position.set(0, h - 0.04, -d / 2);
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, w - 0.2, 8).rotateZ(Math.PI / 2), steel); rail.position.set(0, 0.95, -d + 0.08);
      const cop = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.52), copMat); cop.rotation.y = -Math.PI / 2; cop.position.set(w / 2 - 0.035, 1.2, -0.35);
      const copDisp = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.075), dispMat); copDisp.rotation.y = -Math.PI / 2; copDisp.position.set(w / 2 - 0.04, 1.41, -0.35);
      for (const m of [back, sideL, sideR, ceil]) m.receiveShadow = true;
      car.add(floor, back, sideL, sideR, ceil, lamp, rail, cop, copDisp);

      this.lifts.push({
        id, index: i, side, z, group: g, left, right, disp, lanternMat, callMat,
        floor: Math.floor(Math.random() * 20) + 3, from: 0, to: 0, t: 0, travel: 0, moving: false,
        door: 0, doorTarget: 0, stage: null, dest: null, boarded: false, away: 0, announced: false, rode: false, shown: '',
      });
    });
    for (const l of this.lifts) this.drawDisplay(l);
  }

  /** World-space x/z of a point in a lift's car (u across the door, v depth into the car). */
  carPoint(l, u = 0, v = CORE.carDepth / 2) {
    return new THREE.Vector3(l.side * (CORE.x + CORE.wall + v), this.group.position.y, l.z + u * l.side);
  }

  /** Register walls and door colliders in a level's collision world (level floor height y). */
  addColliders(level) {
    const c = level.collision, y = level.floorY, top = y + 3.2;
    const doors = [];
    for (const side of [-1, 1]) {
      const x0 = side * CORE.x, x1 = side * (CORE.x + CORE.wall);
      const [wx0, wx1] = [Math.min(x0, x1), Math.max(x0, x1)];
      // core wall with openings
      let z = CORE.z0;
      for (const lz of [...LIFT_Z].sort((a, b) => a - b)) {
        c.addBox(wx0, z, wx1, lz - CORE.doorW / 2, top);
        z = lz + CORE.doorW / 2;
      }
      c.addBox(wx0, z, wx1, CORE.z1, top);
      // car shells: back wall and side walls (shared between neighbours)
      const bx0 = side * (CORE.x + CORE.wall + CORE.carDepth), bx1 = bx0 + side * 0.2;
      c.addBox(Math.min(bx0, bx1), CORE.z0, Math.max(bx0, bx1), CORE.z1, top);
      for (const lz of LIFT_Z) for (const s of [-1, 1]) {
        const zz = lz + s * (CORE.carW / 2 + 0.05);
        c.addBox(Math.min(x1, bx0), zz - 0.05, Math.max(x1, bx0), zz + 0.05, top);
      }
      // car ceilings keep the camera inside the car
      c.addCameraBox(Math.min(x1, bx0), y + 2.72, CORE.z0, Math.max(x1, bx0), y + 2.9, CORE.z1);
    }
    for (const l of this.lifts) {
      const x0 = l.side * CORE.x, x1 = l.side * (CORE.x + CORE.wall);
      doors.push(c.addBox(Math.min(x0, x1), l.z - CORE.doorW / 2, Math.max(x0, x1), l.z + CORE.doorW / 2, top));
    }
    this.colliders.set(level, { doors, top });
  }

  /** Put the lift bank on a level (same x/z, that level's floor height). */
  attach(level, floorNumber) {
    this.level = level;
    this.currentFloor = floorNumber;
    this.group.position.y = level.floorY;
    this.group.updateMatrixWorld(true);
    this.syncDoorColliders();
  }

  syncDoorColliders() {
    const cs = this.level && this.colliders.get(this.level);
    if (!cs) return;
    this.lifts.forEach((l, i) => { cs.doors[i].top = l.door > 0.85 ? -1e6 : cs.top; });
  }

  /** Is a world position inside a lift car? */
  inCar(l, pos) {
    const depth = (pos.x - l.side * (CORE.x + CORE.wall)) * l.side;
    return depth > 0.35 && depth < CORE.carDepth && Math.abs(pos.z - l.z) < CORE.carW / 2;
  }

  /** Door sensor: is someone standing in the doorway (just inside or just outside)? */
  inDoorway(l, pos) {
    const depth = (pos.x - l.side * (CORE.x + CORE.wall)) * l.side;
    return depth > -0.75 && depth < 0.6 && Math.abs(pos.z - l.z) < CORE.doorW / 2 + 0.35;
  }

  /** Clearly out in the corridor (not in the car, not in the doorway). */
  outside(l, pos) { return !this.inCar(l, pos) && !this.inDoorway(l, pos); }

  /** Still around the lift lobby (in the core corridor or just in front of it). */
  nearby(l, pos) { return Math.abs(pos.x) < CORE.x + 3 && pos.z > CORE.z0 - 1 && pos.z < CORE.z1 + 4; }

  /** The car the player is standing in (any lift), or null. */
  carAt(pos) { return this.lifts.find((l) => this.inCar(l, pos)) || null; }

  /** Direction a lift is travelling: 1 up, -1 down, 0 standing. */
  direction(l) { return l.moving ? Math.sign(l.to - l.from) : 0; }

  /** Release a lift that was called for the player but never boarded. */
  releaseCalls(except) {
    for (const o of this.lifts) if (o !== except && (o.stage === 'called' || (o.stage === 'open' && !o.boarded))) { o.stage = null; o.dest = null; o.doorTarget = 0; }
  }

  /** Bring a lift here, open it, and take whoever boards to `dest`. */
  summon(l, dest) {
    this.releaseCalls(l);
    l.stage = 'called'; l.dest = dest; l.inside = 0;
    if (!l.moving && Math.round(l.floor) === this.currentFloor) { l.floor = this.currentFloor; this.arrived(l); }
    else this.sendTo(l, this.currentFloor);
  }

  /**
   * Destination board (ground floor): assign the free lift nearest to this
   * floor for a trip to `to` (physical floor). Returns the lift or null.
   */
  request(to) {
    if (to === this.currentFloor || to < 0 || to > this.maxFloor) return null;
    const free = this.lifts.filter((l) => !l.stage || l.stage === 'called' || (l.stage === 'open' && !l.boarded));
    if (!free.length) return null;
    free.sort((a, b) => Math.abs(a.floor - this.currentFloor) - Math.abs(b.floor - this.currentFloor));
    this.summon(free[0], to);
    return free[0];
  }

  /**
   * Call button (upper floors): the lift comes and opens; the floor is then
   * chosen on the car's panel. On an open lift it closes the doors instead.
   * @returns {string} what happened, for a toast
   */
  call(l) {
    if (l.stage === 'open') { this.closeDoors(l); return `Lift ${l.id} doors closing`; }
    if (l.stage === 'called') return `Lift ${l.id} is on its way`;
    if (l.stage) return `Lift ${l.id} is busy`;
    this.summon(l, null);
    return l.stage === 'open' ? `Lift ${l.id} is here` : `Lift ${l.id} called`;
  }

  /** Floor chosen on the car's number panel (physical floor index). */
  choose(l, dest) {
    l.dest = dest; l.stage = 'closing'; l.doorTarget = 0;
  }

  /** Close the doors without a destination (an empty lift then returns to G). */
  closeDoors(l) {
    l.dest = null; l.stage = 'closing'; l.doorTarget = 0;
  }

  sendTo(l, floor) {
    l.from = l.floor; l.to = floor; l.t = 0;
    l.travel = Math.abs(l.floor - floor) < 0.01 ? 0.01 : 1.4 + Math.abs(floor - l.floor) / 3.5;
    l.moving = true;
  }

  drawDisplay(l) {
    const f = Math.round(l.floor);
    const dir = this.direction(l) > 0 ? '▲' : this.direction(l) < 0 ? '▼' : '';
    const key = `${f}${dir}${l.stage === 'called' || l.stage === 'open' ? '*' : ''}`;
    if (key === l.shown) return;
    l.shown = key;
    const g = l.disp.canvas.getContext('2d');
    g.fillStyle = '#05070a'; g.fillRect(0, 0, 256, 96);
    g.textBaseline = 'middle';
    g.fillStyle = '#3fb950'; g.font = 'bold 54px system-ui, sans-serif'; g.fillText(l.id, 18, 50);
    g.fillStyle = '#ffb347'; g.font = 'bold 60px ui-monospace, monospace'; g.fillText(floorLabel(f), 100, 52);
    g.fillStyle = '#e6edf3'; g.font = '48px system-ui'; g.fillText(dir, 196, 50);
    l.disp.texture.needsUpdate = true;
  }

  update(dt, playerPos) {
    // ambient traffic: lifts nobody is using travel between other floors
    this.trafficTimer -= dt;
    if (this.trafficTimer <= 0) {
      this.trafficTimer = 3 + Math.random() * 6;
      const idle = this.lifts.filter((l) => !l.stage && !l.moving && l.door <= 0);
      if (idle.length) {
        const l = idle[(Math.random() * idle.length) | 0];
        let f = this.currentFloor;
        while (f === this.currentFloor) f = Math.floor(Math.random() * (this.maxFloor + 1));
        this.sendTo(l, f);
      }
    }

    for (const l of this.lifts) {
      // movement (floor counter only; the car geometry stays on this level)
      if (l.moving) {
        l.t = Math.min(1, l.t + dt / l.travel);
        const e = l.t * l.t * (3 - 2 * l.t);
        l.floor = l.from + (l.to - l.from) * e;
        if (l.t >= 1) { l.floor = l.to; l.moving = false; this.arrived(l); }
      }
      // doors
      const speed = dt / 1.1;
      l.door = l.doorTarget > l.door ? Math.min(l.doorTarget, l.door + speed) : Math.max(l.doorTarget, l.door - speed);
      const open = l.door * (CORE.doorW / 2 - 0.04);
      l.left.position.x = -CORE.doorW / 4 - DOOR_GAP / 4 - open; l.right.position.x = CORE.doorW / 4 + DOOR_GAP / 4 + open;
      const waiting = l.stage === 'called' || l.stage === 'open';
      l.lanternMat.emissiveIntensity = waiting ? 1.6 + Math.sin(performance.now() * 0.008) * 0.6 : 0;
      l.callMat.emissiveIntensity = l.stage === 'called' ? 1.8 : 0.05;

      const inCar = this.inCar(l, playerPos), inDoor = this.inDoorway(l, playerPos);
      // door sensor: never close on someone standing in the doorway
      if (l.stage === 'closing' && l.door > 0 && inDoor) { l.stage = 'open'; l.doorTarget = 1; l.away = 0; l.inside = 0; }

      if (l.stage === 'open') {
        if (l.door >= 0.95 && !l.announced) { l.announced = true; this.callbacks.onDoorsOpen?.(l, l.rode); l.rode = false; }
        if (inCar) l.boarded = true;
        // standing in a lift that has somewhere to go: the doors close by themselves
        l.inside = inCar && l.dest != null && l.dest !== Math.round(l.floor) ? (l.inside || 0) + dt : 0;
        if (l.inside > 0.8) { l.stage = 'closing'; l.doorTarget = 0; l.inside = 0; }
        else if (inCar || inDoor) l.away = 0;
        else {
          l.away += dt;
          // stepped out after riding/boarding: close soon. Called but never boarded:
          // wait while the player is still around the lift lobby.
          const limit = l.boarded ? 1.2 : this.nearby(l, playerPos) ? Infinity : 4;
          if (l.away > limit) this.closeDoors(l);
        }
      } else if (l.stage === 'closing' && l.door <= 0) {
        if (inCar && l.dest != null && l.dest !== Math.round(l.floor)) {
          l.stage = 'riding'; this.callbacks.onDepart?.(l); this.sendTo(l, l.dest);
        } else if (inCar) {
          l.stage = 'open'; l.doorTarget = 1; l.away = 0; l.announced = true; l.dest = null;   // nowhere to go: reopen
        } else {
          // empty: release it, and send it back down to the ground floor
          l.stage = null; l.dest = null; l.boarded = false;
          if (Math.round(l.floor) !== 0) this.sendTo(l, 0);
        }
      }
      this.drawDisplay(l);
    }
    this.syncDoorColliders();
  }

  arrived(l) {
    if (l.stage === 'called') {
      l.stage = 'open'; l.doorTarget = 1; l.away = 0; l.inside = 0; l.boarded = false; l.announced = false; l.rode = false;
      this.callbacks.onPickup?.(l);
    } else if (l.stage === 'riding') {
      this.callbacks.onArrive?.(l);       // the game switches level here (doors closed)
      l.stage = 'open'; l.doorTarget = 1; l.away = 0; l.inside = 0; l.boarded = true; l.announced = false; l.rode = true; l.dest = null;
    }
  }
}
