// =====================================================================
//  The cast: who works on the office floors, who hangs around the campus
//  and the reception. Men are the base character dressed with wardrobe
//  parts; women are separately generated models (public/models/people/).
// =====================================================================
import * as THREE from 'three';
import { NPC, npcClips } from './npc.js';
import { loadCharacter } from './character.js';
import { createDeskClips } from './deskwork.js';
import { OFFICE_Y } from './interior.js';
import { CAST } from './lines.js';

const PATH_Y = 0.05;
const O = (x, z) => new THREE.Vector3(x, OFFICE_Y, z);
const C = (x, z) => new THREE.Vector3(x, PATH_Y, z);

/** Female models (generated with Ara 3D Gen, see tools/character/people/). */
export const WOMEN = {
  ananya: { url: './public/models/people/ananya-hr.glb', name: 'Ananya Iyer', title: 'HR Business Partner' },
  kavya: { url: './public/models/people/kavya.glb', name: 'Kavya Nair', title: 'Product Designer', team: 'the design system' },
  meera: { url: './public/models/people/meera.glb', name: 'Meera Joshi', title: 'Senior Engineer', team: 'payments' },
  zoya: { url: './public/models/people/zoya.glb', name: 'Zoya Khan', title: 'Data Scientist', team: 'the ML platform' },
};

const OFFICE_POIS = [
  { pos: O(12.4, -8.4), yaw: Math.PI / 2, clip: 'texting' },     // kitchen island
  { pos: O(12.4, -11.2), yaw: Math.PI / 2, clip: 'idle' },
  { pos: O(18.1, -12.8), yaw: Math.PI / 2, clip: 'phone' },      // by the counter
  { pos: O(11.4, -5.4), yaw: Math.PI, clip: 'texting' },
  { pos: O(-18.8, 7.6), yaw: -Math.PI / 2, clip: 'phone' },      // west window
  { pos: O(18.8, 7.6), yaw: Math.PI / 2, clip: 'idle' },         // east window
  { pos: O(0.9, 12.5), yaw: 0, clip: 'idle' },                   // whiteboard
  { pos: O(4.2, 3.4), yaw: -Math.PI / 4, clip: 'texting' },
];

export function deskAt(level, x, z, yaw) {
  return level.seats.find((s) => s.kind === 'desk' && s.desk && Math.abs(s.desk.x - x) < 0.01 && Math.abs(s.desk.z - z) < 0.01 && Math.abs(Math.cos(s.yaw) - Math.cos(yaw)) < 0.01);
}
const seatNear = (seats, x, z, kind) => seats.filter((s) => !kind || s.kind === kind).sort((a, b) => Math.hypot(a.stand.x - x, a.stand.z - z) - Math.hypot(b.stand.x - x, b.stand.z - z))[0];

/**
 * Spawn the men (base model clones) on every level.
 * @returns {object} { office, campus, lobby } arrays, and the receptionist
 */
export function spawnMen({ crowd, world, interior, campus, source, clips, wardrobe }) {
  const office = interior.office, lobby = interior.lobby;
  const dyn = world.groups[1];               // campus "dynamic" group (moves with the campus view)
  const made = [];
  const make = (level, parent, spec, routine, position, yaw = 0) => {
    const npc = new NPC(source, clips, { parent, position, yaw, role: spec.role || 'colleague', name: spec.name || '', title: spec.title || '', collision: level.collision });
    const c = CAST[spec.name];
    npc.team = c?.team || spec.team; npc.voice = c?.voice; if (c) npc.title = c.title;
    if (c?.lines && routine.lines) routine.lines = c.lines;
    crowd.add(level, npc, routine);
    if (wardrobe && spec.look) npc.dress(wardrobe, spec.look).catch((e) => console.warn(`${spec.name}: outfit unavailable`, e.message));
    made.push(npc);
    return npc;
  };

  // ---------------- office floor ----------------
  const sofa = office.seats.filter((s) => s.sofa && Math.abs(s.stand.z - 8.2) < 0.1);
  make(office, office.group, { name: 'Rohan Mehta', title: 'Backend Developer', team: 'the orders API', look: { outfit: 'blue-shirt', hair: 'short04', skin: 'young_asian_male' } },
    { type: 'worker', desk: deskAt(office, 15.2, 4, 0), pois: OFFICE_POIS }, O(15.2, 3));
  make(office, office.group, { name: 'Arjun Rao', title: 'Frontend Developer', team: 'the web app', look: { outfit: 'black-tee', hair: 'short01', skin: 'young_asian_male', shoes: 'black' } },
    { type: 'worker', desk: deskAt(office, 11.6, 5.05, Math.PI), pois: OFFICE_POIS, breakMin: 45, breakMax: 110 }, O(11.6, 6));
  make(office, office.group, { name: 'Kabir Singh', title: 'DevOps Engineer', team: 'infrastructure', look: { outfit: 'field-jacket', hair: 'short02', skin: 'young_asian_male' } },
    { type: 'worker', desk: deskAt(office, -15.2, 4, 0), pois: OFFICE_POIS, away: true }, O(12.4, -11.2), Math.PI / 2);
  make(office, office.group, { name: 'Daniel Brooks', title: 'QA Engineer', team: 'test automation', look: { outfit: 'striped-shirt', hair: 'short01', skin: 'young_caucasian_male2' } },
    { type: 'worker', desk: deskAt(office, -11.6, 10, 0), pois: OFFICE_POIS }, O(-11.6, 9));
  make(office, office.group, { name: 'Vikram Iyer', title: 'Engineering Manager', team: 'the core team', look: { outfit: 'navy-shirt', hair: 'short04', skin: 'young_asian_male', shoes: 'navy' } },
    { type: 'wander', favourite: sofa[0], pois: OFFICE_POIS }, O(18.8, 7.6), Math.PI / 2);
  make(office, office.group, { name: 'Samuel Okafor', title: 'Data Engineer', team: 'analytics', look: { outfit: 'black-tee', hair: 'afro01', skin: 'young_african_male' } },
    { type: 'worker', desk: deskAt(office, 13.4, 10, 0), pois: OFFICE_POIS, breakMin: 90, breakMax: 200 }, O(13.4, 9));

  // ---------------- reception ----------------
  const receptionist = make(lobby, lobby.group, { role: 'reception', look: { outfit: 'blue-shirt', hair: 'short04', skin: 'young_asian_male' } },
    { type: 'script' }, lobby.receptionist.position, lobby.receptionist.yaw);
  make(lobby, lobby.group, { role: 'guard', name: 'Bhupinder Singh', title: 'Security', team: 'keeping everyone safe', look: { outfit: 'black-tee', hair: 'short01', skin: 'young_african_male', shoes: 'black' } },
    { type: 'static', idleClip: 'idle' }, new THREE.Vector3(7.6, 0, -1.2), 0);
  make(lobby, lobby.group, { name: 'Aditya Verma', title: 'Visitor', team: 'an interview today', look: { outfit: 'striped-shirt', hair: 'short02', skin: 'young_asian_male' } },
    { type: 'seated', seat: seatNear(lobby.seats.filter((s) => s.sofa), -13.6, 3.4) }, new THREE.Vector3(-13.6, 0, 3.4));
  const lobbyNav = crowd.get(lobby).nav;
  const snap = (nav, x, z, y) => { const c = nav.nearestFree(x, z); const [px, pz] = c ? nav.centre(c[0], c[1]) : [x, z]; return new THREE.Vector3(px, y, pz); };
  make(lobby, lobby.group, { name: 'Tarun Shah', title: 'Courier', team: 'deliveries', look: { outfit: 'field-jacket', hair: 'short01', skin: 'young_caucasian_male2' } },
    { type: 'static', idleClip: 'texting' }, snap(lobbyNav, -7.5, 11.5, 0), -Math.PI / 2);

  // ---------------- campus ----------------
  const campusNav = crowd.get(campus).nav;
  const ring = [];
  for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; ring.push(C(Math.sin(a) * 8.6, -4 + Math.cos(a) * 8.6)); }
  make(campus, dyn, { name: 'Leo Fernandes', title: 'Mobile Developer', team: 'the Android app', look: { outfit: 'black-tee', hair: 'short01', skin: 'young_african_male', shoes: 'red' } },
    { type: 'loop', clip: 'run', speed: 3.4, points: [C(-13, -15), C(13, -15), C(13, 9.6), C(-13, 9.6)], chat: false }, C(-13, -15));
  make(campus, dyn, { name: 'Nikhil Bose', title: 'Architect', team: 'system design', look: { outfit: 'striped-shirt', hair: 'short04', skin: 'young_caucasian_male2' } },
    { type: 'loop', speed: 1.25, points: ring }, ring[0].clone());
  const pairA = make(campus, dyn, { name: 'Harsh Patel', title: 'Security Engineer', team: 'app security', look: { outfit: 'blue-shirt', hair: 'short02', skin: 'young_asian_male', shoes: 'grey' } },
    { type: 'static', idleClip: 'chat', lines: ['So I told him, it works on my machine!', 'Kubernetes? For a to-do app?', 'Coffee first, then code.'], faceAt: C(7.7, 8.3) }, snap(campusNav, 6.5, 7.4, PATH_Y));
  make(campus, dyn, { name: 'Imran Qureshi', title: 'SRE', team: 'reliability', look: { outfit: 'field-jacket', hair: 'afro01', skin: 'young_african_male' } },
    { type: 'static', idleClip: 'idle', lines: ['Haha, classic.', 'Ship it on Friday, what could go wrong?', 'Pager went off at 3 a.m. again.'], faceAt: pairA.position.clone() }, snap(campusNav, 7.7, 8.3, PATH_Y));
  make(campus, dyn, { name: 'Sameer Gupta', title: 'Product Manager', team: 'growth', look: { outfit: 'navy-shirt', hair: 'short01', skin: 'young_asian_male', shoes: 'black' } },
    { type: 'static', idleClip: 'phone' }, snap(campusNav, -13, -3.5, PATH_Y), Math.PI / 2);
  make(campus, dyn, { name: 'Ravi Kumar', title: 'Intern', team: 'everything, apparently', look: { outfit: 'blue-shirt', hair: 'afro01', skin: 'young_african_male' } },
    { type: 'seated', seat: seatNear(world.seats, -10, 10.42, 'bench') }, C(-10, 10.4));
  // pair faces each other
  return { receptionist, made };
}

/**
 * Load the women in the background and add them when ready.
 * @returns {Promise<{ananya?: NPC}>}
 */
export async function spawnWomen({ crowd, world, interior, campus, onHR }) {
  const office = interior.office;
  const load = async (key) => {
    try {
      const { scene, clips, extra } = await loadCharacter(WOMEN[key].url, null, { required: ['idle', 'walk'] });   // NPC models have no run/jump clips
      let desk = null;
      try { desk = clips.sitIdle ? createDeskClips(scene, clips.sitIdle) : null; } catch (e) { console.warn(`${key}: desk clips`, e.message); }
      return { scene, clips: npcClips(clips, extra, desk) };
    } catch (e) { console.warn(`${WOMEN[key].name} unavailable:`, e.message); return null; }
  };
  const make = (m, level, parent, key, routine, position, yaw = 0, role = 'colleague') => {
    const w = WOMEN[key];
    const npc = new NPC(m.scene, m.clips, { parent, position, yaw, role, name: w.name, title: w.title, collision: level.collision, female: true });
    const c = CAST[w.name];
    npc.team = c?.team || w.team; npc.voice = c?.voice;
    if (c?.lines && routine.lines) routine.lines = c.lines;
    crowd.add(level, npc, routine);
    return npc;
  };
  const out = {};
  const hr = await load('ananya');
  if (hr) { out.ananya = make(hr, office, office.group, 'ananya', { type: 'script' }, O(0.8, -0.9), Math.PI, 'hr'); onHR?.(out.ananya); }
  const [kavya, meera, zoya] = await Promise.all([load('kavya'), load('meera'), load('zoya')]);
  const pois = OFFICE_POIS;
  if (kavya) out.kavya = make(kavya, office, office.group, 'kavya', { type: 'worker', desk: deskAt(office, -15.2, 10, 0), pois }, O(-15.2, 9));
  if (meera) out.meera = make(meera, office, office.group, 'meera', { type: 'worker', desk: deskAt(office, 11.6, 4, 0), pois, away: true }, O(18.1, -12.8), Math.PI / 2);
  if (zoya) {
    const nav = crowd.get(campus).nav, c = nav.nearestFree(20, -19.5), [x, z] = c ? nav.centre(c[0], c[1]) : [20, -19.5];
    out.zoya = make(zoya, campus, world.groups[1], 'zoya', { type: 'static', idleClip: 'texting', waveNear: true, lines: ['Big day? The tower is right there, east side!'] }, C(x, z), -Math.PI / 2);
  }
  return out;
}
