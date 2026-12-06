// =====================================================================
//  Work desks with a laptop and a rolling chair, usable as seats
//  (E -> sit down, chair slides in, desk-work animations).
//  Shared by the campus and the tower's office floors.
// =====================================================================
import * as THREE from 'three';
import { CONFIG } from './config.js';

const DESK_TOP = 0.79;

function codeTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 160;
  const g = c.getContext('2d');
  g.fillStyle = '#0d1117'; g.fillRect(0, 0, 256, 160);
  g.fillStyle = '#161b22'; g.fillRect(0, 0, 256, 14);
  const colors = ['#ff7b72', '#79c0ff', '#d2a8ff', '#a5d6ff', '#7ee787', '#e6edf3', '#8b949e'];
  for (let y = 22, i = 0; y < 154; y += 9, i++) {
    let x = 8 + ((i * 7) % 4) * 10;
    for (let k = 0; k < 2 + ((i * 13) % 5); k++) {
      const len = 10 + ((i * 31 + k * 17) % 40);
      g.fillStyle = colors[(i + k * 3) % colors.length]; g.fillRect(x, y, len, 4); x += len + 6;
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

let M = null;
function materials() {
  if (M) return M;
  const code = codeTexture();
  M = {
    desk: new THREE.MeshStandardMaterial({ color: 0xe8e2d6, roughness: 0.6 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xb9bcc2, roughness: 0.35, metalness: 0.7 }),
    keys: new THREE.MeshStandardMaterial({ color: 0x2a2d31, roughness: 0.8 }),
    pad: new THREE.MeshStandardMaterial({ color: 0x9da1a7, roughness: 0.4, metalness: 0.5 }),
    screen: new THREE.MeshStandardMaterial({ map: code, emissive: 0xffffff, emissiveMap: code, emissiveIntensity: 0.8, roughness: 0.3 }),
    chair: new THREE.MeshStandardMaterial({ color: 0x24292f, roughness: 0.7 }),
  };
  return M;
}

/**
 * Add a desk. The user sits on the desk's local -Z side facing +Z; `yaw`
 * rotates that (must be a multiple of 90° for the axis-aligned collider).
 * @param {object} o { parent, collision, seats, x, z, y = floor height, yaw }
 */
export function addDesk({ parent, collision, seats, x, z, y = 0, yaw = 0 }) {
  const m = materials();
  const slide = CONFIG.interaction.deskSlide, sitBack = CONFIG.character.sitBackOffset;
  const f = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  const g = new THREE.Group();
  g.position.set(x, y, z); g.rotation.y = yaw;
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.04, 0.7), m.desk);
  top.position.y = DESK_TOP - 0.02; top.castShadow = top.receiveShadow = true; g.add(top);
  for (const [lx, lz] of [[-0.64, -0.29], [0.64, -0.29], [-0.64, 0.29], [0.64, 0.29]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, DESK_TOP - 0.04, 0.05), m.metal);
    leg.position.set(lx, (DESK_TOP - 0.04) / 2, lz); g.add(leg);
  }
  // laptop: keyboard 0.14 m in from the near edge (local z = -0.35)
  const kbZ = -0.35 + 0.14;
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.018, 0.24), m.metal);
  base.position.set(0, DESK_TOP + 0.009, kbZ + 0.06); base.castShadow = true; g.add(base);
  const keys = new THREE.Mesh(new THREE.PlaneGeometry(0.29, 0.1), m.keys);
  keys.rotation.x = -Math.PI / 2; keys.position.set(0, DESK_TOP + 0.0185, kbZ + 0.05); g.add(keys);
  const pad = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.055), m.pad);
  pad.rotation.x = -Math.PI / 2; pad.position.set(0, DESK_TOP + 0.0186, kbZ - 0.03); g.add(pad);
  const lid = new THREE.Group(); lid.position.set(0, DESK_TOP + 0.018, kbZ + 0.18); lid.rotation.x = -0.28; g.add(lid);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.23, 0.01), m.metal); back.position.y = 0.115; back.castShadow = true; lid.add(back);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.31, 0.2), m.screen);
  screen.position.set(0, 0.115, -0.0055); screen.rotation.y = Math.PI; lid.add(screen);
  parent.add(g);
  collision.addBoxCentered(x, z, Math.abs(f.x) > 0.5 ? 0.7 : 1.4, Math.abs(f.x) > 0.5 ? 1.4 : 0.7, y + DESK_TOP + 0.4);

  // Seated root sits 0.47 m past the near edge (under the desk); the standing
  // spot is `slide` metres further back, where the chair waits.
  const edge = new THREE.Vector3(x, y, z).addScaledVector(f, -0.35);
  const seatedRoot = edge.clone().addScaledVector(f, 0.47);
  const stand = seatedRoot.clone().addScaledVector(f, -slide);

  // Rolling office chair on five casters (moves with the player).
  const chair = new THREE.Group();
  const seatTop = CONFIG.character.seatHeight;
  const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.07, 0.46), m.chair); cushion.position.y = seatTop - 0.035;
  const backRest = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.48, 0.06), m.chair); backRest.position.set(0, seatTop + 0.33, -0.25); backRest.rotation.x = -0.1;
  const spine = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.3, 0.03), m.metal); spine.position.set(0, seatTop + 0.08, -0.25);
  const gas = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, seatTop - 0.16, 10), m.metal); gas.position.y = (seatTop - 0.16) / 2 + 0.1;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.05, 10), m.chair); hub.position.y = 0.1;
  for (const p of [cushion, backRest]) { p.castShadow = true; p.receiveShadow = true; }
  chair.add(cushion, backRest, spine, gas, hub);
  const casterGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.025, 10).rotateZ(Math.PI / 2);
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.03, 0.28), m.chair);
    leg.position.set(Math.sin(a) * 0.14, 0.085, Math.cos(a) * 0.14); leg.rotation.y = a; leg.rotation.x = 0.12;
    const caster = new THREE.Mesh(casterGeo, m.metal);
    caster.position.set(Math.sin(a) * 0.27, 0.0125, Math.cos(a) * 0.27); caster.rotation.y = a;
    chair.add(leg, caster);
  }
  chair.rotation.y = yaw;
  const chairHome = stand.clone().addScaledVector(f, -sitBack);
  chair.position.copy(chairHome);
  parent.add(chair);
  const chairCollider = collision.addCircle(chairHome.x, chairHome.z, 0.27, y + 1.0);

  const seat = {
    kind: 'desk', label: 'Work on laptop', yaw, stand, desk: { x, z },
    setChairOffset(amount) {
      chair.position.copy(chairHome).addScaledVector(f, amount);
      chairCollider.x = chair.position.x; chairCollider.z = chair.position.z;
    },
  };
  seats.push(seat);
  return { group: g, chair, seat };
}
