// =====================================================================
//  Milestone 1: "First Day".
//
//  1. Ananya Iyer (HR) phones you on the campus. You ask for the address
//     and repeat it back: DEV LIFE Tower, Floor 25.
//  2. Go there: tower -> destination board -> lift -> floor 25.
//  3. Meet her by the lifts. She asks you to follow her to her cabin.
//  4. In the cabin she hands you a laptop.
//  5. She walks you to your desk: it is yours (nobody will ask for it).
//  Progress is saved; reloading resumes at the last checkpoint.
// =====================================================================
import * as THREE from 'three';
import { OFFICE_Y } from './interior.js';
import { floorLabel } from './lifts.js';

const KEY = 'devlife.story.v1';
export const HR_FLOOR = 24;                     // physical floor index: labelled "25" (no 13th floor)
const HR = { name: 'Ananya Iyer', title: 'HR Business Partner · DEV LIFE', avatar: '👩🏽‍💼', color: '#8957e5' };
const YOU = { name: 'You', title: 'New software engineer', avatar: '🧑🏻‍💻', color: '#1f6feb' };
const P = (x, z) => new THREE.Vector3(x, OFFICE_Y, z);
const SPOT = {
  meet: P(0.8, -0.9), meetYaw: Math.PI,          // by the lift lobby, facing the lifts
  cabin: P(-12.3, -7.1), cabinYaw: 0.55,         // in her cabin (the meeting room), facing the door
  desk: P(-12.3, 2.0),                            // beside your desk
  deskSeat: { x: -13.4, z: 4 },                   // your desk (row 1, west cluster)
};
const HEAD = 'MILESTONE 1 · FIRST DAY';

export class Story {
  /**
   * @param {object} o { scene, ui (StoryUI), toast, crowd, world, interior, lifts, input, getPlayer, getLevel, getFloor, camera }
   */
  constructor(o) {
    Object.assign(this, o);
    this.save = this.load();
    this.stage = this.save.m1 || 'intro';
    this.t = 0;
    this.hr = null;
    this.busy = false;           // a dialogue is running
    this.items = this.save.laptop ? [{ icon: '💻', name: 'DEV LIFE laptop' }] : [];
    this.marker = this.makeMarker();
    o.scene.add(this.marker);
    this.deskSeat = this.interior.office.seats.find((s) => s.kind === 'desk' && s.desk && Math.abs(s.desk.x - SPOT.deskSeat.x) < 0.01 && Math.abs(s.desk.z - SPOT.deskSeat.z) < 0.01 && Math.abs(s.yaw) < 0.01);
    this.buildProps();
    // "Talk to Ananya" on the office floor
    const self = this;
    this.interior.office.actions.push({
      id: 'hr-talk',
      get pos() { return self.hr ? self.hr.root.position : P(0, 999); },
      radius: 1.9,
      get label() { return 'Talk to Ananya (HR)'; },
      enabled: () => !!this.hr && this.getFloor() === HR_FLOOR && !this.busy && !this.hr.path,
    });
    this.ui.setInventory(this.items);
  }

  load() { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } }
  persist(patch) { Object.assign(this.save, patch); try { localStorage.setItem(KEY, JSON.stringify(this.save)); } catch { /* private mode */ } }

  /** Start over (also used by tests). */
  reset() {
    try { localStorage.removeItem(KEY); } catch { /* ignore */ }
    this.save = {}; this.stage = 'intro'; this.t = 0; this.items = []; this.ui.setInventory([]);
    this.ui.closeDialogue(); this.busy = false;
    this.placeHR();
    this.updateProps();
  }

  /** Is this the player's own desk (nobody comes to claim it)? */
  isPlayerSeat(seat) { return seat === this.deskSeat && this.getFloor() === HR_FLOOR && this.save.desk; }

  // ------------------------------------------------------------ props
  makeMarker() {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffc83d, emissiveIntensity: 1.6 });
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.2), mat); gem.scale.y = 1.5; g.add(gem);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.025, 8, 32).rotateX(Math.PI / 2), mat); ring.position.y = -0.45; g.add(ring);
    g.visible = false; g.name = 'Objective marker';
    g.traverse((m) => { m.castShadow = false; });
    return g;
  }

  buildProps() {
    const L = this.interior.office;
    const tex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
    const plate = (w, h, t, x, y, z, ry = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.35, roughness: 0.5 })); m.position.set(x, y, z); m.rotation.y = ry; L.group.add(m); return m; };
    // HR cabin sign on the meeting-room glass
    this.cabinSign = plate(1.6, 0.42, tex(512, 134, (g, w, h) => {
      g.fillStyle = '#f6f3ee'; g.fillRect(0, 0, w, h); g.fillStyle = '#8957e5'; g.fillRect(0, 0, 16, h);
      g.fillStyle = '#1f2328'; g.font = 'bold 46px system-ui'; g.fillText('Ananya Iyer', 40, 62);
      g.fillStyle = '#57606a'; g.font = '30px system-ui'; g.fillText('HR Business Partner', 40, 108);
    }), -13.6, OFFICE_Y + 1.6, -3.93);
    // laptop box on her table
    this.laptopBox = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.07, 0.3), new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.6 }));
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.425, 0.072, 0.06), new THREE.MeshStandardMaterial({ color: 0x3fb950, roughness: 0.5 }));
    this.laptopBox.add(box, band); this.laptopBox.position.set(-13.3, OFFICE_Y + 0.82, -9.55); this.laptopBox.rotation.y = 0.2;
    L.group.add(this.laptopBox);
    // your name plate on the desk divider
    this.namePlate = plate(0.6, 0.16, tex(384, 102, (g, w, h) => {
      g.fillStyle = '#0d1117'; g.fillRect(0, 0, w, h); g.fillStyle = '#3fb950'; g.font = 'bold 34px ui-monospace, monospace'; g.fillText('★ YOU', 18, 44);
      g.fillStyle = '#e6edf3'; g.font = '26px system-ui'; g.fillText('New joiner · Floor 25', 18, 84);
    }), SPOT.deskSeat.x, OFFICE_Y + 1.05, SPOT.deskSeat.z + 0.495, Math.PI);
    this.updateProps();
  }

  updateProps() {
    const f = this.getFloor?.() === HR_FLOOR;
    this.cabinSign.visible = f;
    this.laptopBox.visible = f && !this.save.laptop;
    this.namePlate.visible = f && !!this.save.desk;
    if (this.deskSeat) this.deskSeat.label = f && this.save.desk ? 'Work at your desk' : 'Work on laptop';
  }

  // ------------------------------------------------------------ HR
  attachHR(npc) {
    this.hr = npc;
    npc.blockedLine = 'Excuse me, ji!';
    this.placeHR();
  }

  placeHR() {
    const hr = this.hr;
    if (!hr) return;
    hr.path = null;
    const atMeet = this.stage === 'intro' || this.stage === 'ringing' || this.stage === 'call' || this.stage === 'goto' || this.stage === 'meet';
    hr.root.position.copy(atMeet ? SPOT.meet : SPOT.cabin);
    hr.yaw = hr.targetYaw = atMeet ? SPOT.meetYaw : SPOT.cabinYaw;
    hr.root.rotation.y = hr.yaw;
    hr.idleClip = 'idle'; hr.play('idle', 0);
  }

  /** HR walks to `target`; she waits (and calls out) if the player falls behind. */
  lead(target, onArrive) {
    this.leading = { target, onArrive, waiting: false };
    this.crowd.goTo(this.hr, target, () => { const cb = this.leading?.onArrive; this.leading = null; cb?.(); }, 1.25);
  }

  updateLead(player) {
    const L = this.leading, hr = this.hr;
    if (!L) return;
    const d = hr.root.position.distanceTo(player.position);
    if (!L.waiting && d > 6.5 && hr.path) {
      L.waiting = true; L.rest = hr.path; hr.path = null; hr.state = 'idle'; hr.play('idle');
      hr.faceTowards(player.position.x, player.position.z); hr.lookAtPlayer = 3;
      hr.say(['Arre, this way! Keep up!', 'Over here! Don\'t get lost on day one.', 'This way, new joiner!'][(Math.random() * 3) | 0], 3, { gesture: false });
    } else if (L.waiting && d < 3.2) {
      L.waiting = false;
      this.crowd.goTo(hr, L.target, () => { const cb = this.leading?.onArrive; this.leading = null; cb?.(); }, 1.25);
    } else if (L.waiting) {
      hr.faceTowards(player.position.x, player.position.z);
    }
  }

  // ------------------------------------------------------------ dialogue
  async line(who, text) {
    if (who === HR && this.hr) { this.hr.speech = { text: '', t: Math.min(6, 1.4 + text.length * 0.05) }; this.hr.expression = 'friendly'; }
    await this.ui.say(who, text);
  }

  async ask(who, text, options) {
    if (who === HR && this.hr) { this.hr.speech = { text: '', t: Math.min(6, 1.4 + text.length * 0.05) }; }
    return this.ui.choose(who, text, options);
  }

  /** Face-to-face conversation: the player stops, both face each other. */
  async faceToFace(fn) {
    const player = this.getPlayer();
    this.busy = true;
    this.input.enabled = false;
    if (this.hr) {
      this.hr.faceTowards(player.position.x, player.position.z); this.hr.lookAtPlayer = 999;
      if (player.mode === 'move') { player.yaw = Math.atan2(this.hr.root.position.x - player.position.x, this.hr.root.position.z - player.position.z); player.root.rotation.y = player.yaw; }
    }
    try { await fn(); } finally {
      this.ui.closeDialogue();
      this.input.enabled = true;
      this.busy = false;
      if (this.hr) { this.hr.lookAtPlayer = 1; this.hr.expression = 'relaxed'; }
    }
  }

  async phoneCall() {
    const player = this.getPlayer();
    this.stage = 'ringing';
    await this.ui.ring(HR);
    this.stage = 'call';
    this.busy = true;
    player.setOnCall(true);        // phone at his ear, even if he walks during the call
    player.startEmote('KeyF');     // full-body call animation while he stands
    const via = { ...HR, via: 'phone' }, me = { ...YOU, via: 'phone' };
    await this.ui.say(via, 'Hello? Hello! Am I speaking with our new software engineer? This is Ananya Iyer from HR at DEV LIFE. Congratulations, and welcome to the family!');
    const a = await this.ui.choose(me, '', ['Yes, that\'s me! Thank you so much.', 'Hi Ananya! I was waiting for this call.']);
    await this.ui.say(via, a === 0
      ? 'Super! So, today is your Day One. Very exciting! I already printed your welcome kit… and ate one of the welcome laddoos. Quality check, you understand.'
      : 'Waiting? Arre, I should have called earlier then! Okay, today is your Day One. Your welcome kit is ready, minus one laddoo. Quality check.');
    await this.ui.say(via, 'You know where to come, na?');
    await this.ui.choose(me, '', ['Could you confirm the address once?', 'Umm… please remind me.']);
    await this.ui.say(via, 'Of course. Note it down: DEV LIFE Tower, the tall glass tower on the east side of the campus. Take the lift to Floor 25, and I\'ll meet you near the lifts.');
    await this.ui.say(via, 'Now tell me back once, just so I know you were listening and not watching cat videos.');
    for (;;) {
      const c = await this.ui.choose(me, 'So the address is…', ['DEV LIFE Tower, Floor 25.', 'DEV LIFE Tower, Floor 13.', 'Tech Park Block B, Floor 25.']);
      if (c === 0) break;
      await this.ui.say(via, c === 1
        ? 'Floor 13? We don\'t even have a 13th floor! Building management skipped it, after 12 comes 14. Try again.'
        : 'Tech Park?! That\'s our competitor! Please don\'t go there on your first day, I\'ll get a heart attack. Try again.');
    }
    await this.ui.say(via, 'Perfect! DEV LIFE Tower, Floor 25. In the lobby, type 25 on the destination board and it tells you which lift to take. Easier than our appraisal process, I promise.');
    await this.ui.say(via, 'See you soon! And smile when you arrive, I\'m taking your ID photo. Bye-bye!');
    this.ui.closeDialogue();
    player.stopEmote();
    player.setOnCall(false);
    this.busy = false;
    this.toast?.('📍 Address saved: DEV LIFE Tower · Floor 25', 3800);
    this.stage = 'goto';
    this.persist({ m1: 'goto' });
  }

  async meet() {
    await this.faceToFace(async () => {
      await this.line(HR, 'You made it! And on time also, very good, very good. Most freshers get lost and end up in the cafeteria.');
      const a = await this.ask(YOU, '', ['Good morning, Ananya! Nice to finally meet you.', 'The lift said 25, my legs say 50.']);
      await this.line(HR, a === 0 ? 'Same here! You look exactly like your interview video, just less nervous.' : 'Haha! Welcome to corporate life. The lifts are the only thing here that never take leave.');
      await this.line(HR, 'Okay, first things first. Follow me to my cabin, I have something for you.');
    });
    this.stage = 'follow-cabin';
    this.lead(SPOT.cabin, () => { this.hr.targetYaw = SPOT.cabinYaw; this.stage = 'cabin'; });
  }

  async cabin() {
    await this.faceToFace(async () => {
      await this.line(HR, 'Welcome to my cabin! Excuse the mess. The plant is fake, but the stress is real.');
      await this.line(HR, 'This is your laptop. Company property, so please, no cartoon stickers on day one. Day two is okay.');
      this.save.laptop = true; this.persist({ laptop: true, m1: 'laptop' });
      this.laptopBox.visible = false;
      this.items = [{ icon: '💻', name: 'DEV LIFE laptop' }]; this.ui.setInventory(this.items);
      this.ui.showItem('💻', 'DEV LIFE laptop', '14" · 32 GB RAM · one very careful previous owner');
      const a = await this.ask(YOU, '', ['Thank you! What\'s the password?', 'Wow, it\'s brand new!']);
      await this.line(HR, a === 0 ? 'It\'s on the sticky note on the back. Very secure, I know. IT will make you change it in five minutes.' : 'Brand new-ish. It belonged to a very careful intern. He\'s a team lead now, so it\'s a lucky laptop!');
      await this.line(HR, 'Now come, let me show you your desk.');
    });
    this.stage = 'follow-desk';
    this.lead(SPOT.desk, () => { this.hr.faceTowards(SPOT.deskSeat.x, SPOT.deskSeat.z); this.stage = 'desk'; });
  }

  async desk() {
    await this.faceToFace(async () => {
      await this.line(HR, 'Ta-da! Your desk. Window side, near the plants. Nobody gets this desk without my blessing.');
      this.save.desk = true; this.persist({ desk: true });
      this.updateProps();
      await this.line(HR, 'This one is only yours. You can sit at other desks or on the sofas too, but those people will come back, and they can be… very territorial. Especially before their first coffee.');
      await this.line(HR, 'Make some friends, they\'re more relaxed about seats. If you need anything, my cabin is right there. Welcome aboard!');
      const a = await this.ask(YOU, '', ['Thanks, Ananya! Happy to be here.', 'Any tips for the first week?']);
      await this.line(HR, a === 0 ? 'That\'s the spirit! Go, settle in.' : 'Tip one: never microwave fish in the pantry. Tip two: say yes to every chai invitation. Bye!');
    });
    this.stage = 'done';
    this.persist({ m1: 'done' });
    this.ui.showBanner('MILESTONE 1 COMPLETE', 'First Day', 'You met HR, got your laptop and your own desk on Floor 25.', 7000);
    this.crowd.goTo(this.hr, SPOT.cabin, () => { this.hr.targetYaw = SPOT.cabinYaw; }, 1.2);
  }

  // ------------------------------------------------------------ frame
  /** Where the objective marker points, and what the objective says. */
  objective() {
    const level = this.getLevel(), floor = this.getFloor(), lobby = this.interior.lobby, office = this.interior.office;
    const s = this.stage;
    if (s === 'intro' || s === 'ringing' || s === 'call') return null;
    if (s === 'goto' || s === 'meet') {
      if (level === office && floor === HR_FLOOR) return { text: 'Meet Ananya (HR) near the lifts on Floor 25', target: this.hr?.root.position, lift: 2.35 };
      if (level.name === 'Campus') { const a = this.world.actions.find((x) => x.id === 'enter-tower'); return { text: 'Go to DEV LIFE Tower (east side of the campus), Floor 25', target: a.pos, lift: 3 }; }
      if (level === lobby) {
        const l = this.lifts.lifts.find((x) => x.dest === HR_FLOOR && (x.stage === 'called' || x.stage === 'open'));
        if (l) return { text: `Take lift ${l.id} to Floor 25`, target: new THREE.Vector3(l.side * 5.6, 0, l.z), lift: 2.8 };
        if (this.lifts.carAt(this.getPlayer().position)) return { text: 'Riding to Floor 25…', target: null };
        return { text: 'Type 25 on the destination board in the lift lobby', target: new THREE.Vector3(0, 0, -5.4), lift: 2.2 };
      }
      if (level === office) {
        if (this.lifts.carAt(this.getPlayer().position)) return { text: 'Choose 25 on the lift panel (E)', target: null };
        return { text: `This is Floor ${floorLabel(floor)}. Call a lift and go to Floor 25`, target: P(-5.35, -6.95), lift: 2.4 };
      }
    }
    if (level !== office || floor !== HR_FLOOR) {
      if (s === 'done') return this.save.satAtDesk ? null : { text: 'Your desk is on Floor 25 · sit and start working', target: null };
      return { text: 'Go back to Floor 25: Ananya is waiting', target: null };
    }
    if (s === 'follow-cabin' || s === 'follow-desk') return { text: 'Follow Ananya', target: this.hr.root.position, lift: 2.35 };
    if (s === 'cabin') return { text: 'Talk to Ananya in her cabin', target: this.hr.root.position, lift: 2.35 };
    if (s === 'laptop') return { text: 'Ananya will show you your desk: talk to her', target: this.hr?.root.position, lift: 2.35 };
    if (s === 'desk') return { text: 'Talk to Ananya at your desk', target: this.hr.root.position, lift: 2.35 };
    if (s === 'done' && !this.save.satAtDesk) return { text: 'Sit at your desk and start working (E)', target: this.deskSeat?.stand, lift: 1.6 };
    return null;
  }

  update(dt) {
    const player = this.getPlayer(), level = this.getLevel(), floor = this.getFloor();
    this.t += dt;
    const onFloor = level === this.interior.office && floor === HR_FLOOR;
    if (this.hr) {
      this.hr.enabled = onFloor; this.hr.root.visible = onFloor;
      if (onFloor && this.leading) this.updateLead(player);
    }
    if (this._lastFloor !== floor || this._lastLevel !== level) { this._lastFloor = floor; this._lastLevel = level; this.updateProps(); }

    // the call comes a few seconds into the game
    if (!this.enabled) { this.marker.visible = false; this.ui.setObjective(HEAD, null); return; }
    if (this.stage === 'intro' && this.t > 5 && !this.ui.open) this.phoneCall();
    // reached floor 25
    if (this.stage === 'goto' && onFloor && this.hr) {
      this.stage = 'meet';
      this.hr.wave(2.4); this.hr.say('There you are! Welcome to Floor 25!', 3);
    }
    if (this.stage === 'cabin' && onFloor && !this.busy && player.position.distanceTo(this.hr.root.position) < 2.8) this.cabin();
    if (this.stage === 'desk' && onFloor && !this.busy && player.position.distanceTo(this.hr.root.position) < 3.0) this.desk();
    if (this.stage === 'done' && !this.save.satAtDesk && player.mode === 'seat' && player.seat === this.deskSeat && onFloor) {
      this.persist({ satAtDesk: true });
      this.toast?.('💻 Your first commit is waiting. Welcome to DEV LIFE!', 3500);
    }

    // objective + marker
    const o = this.objective();
    this.ui.setObjective(HEAD, o?.text || (this.stage === 'done' ? '' : null));
    if (!o) this.ui.setObjective(HEAD, null);
    if (o?.target) {
      this.marker.visible = true;
      this.marker.position.set(o.target.x, o.target.y + (o.lift || 2.4) + Math.sin(this.t * 3) * 0.08, o.target.z);
      this.marker.rotation.y += dt * 2;
      this.ui.setDistance(Math.hypot(o.target.x - player.position.x, o.target.z - player.position.z));
    } else { this.marker.visible = false; this.ui.setDistance(null); }
  }

  /** E on "Talk to Ananya". */
  talk() {
    if (this.busy) return;
    if (this.stage === 'meet' || this.stage === 'goto') this.meet();
    else if (this.stage === 'cabin') this.cabin();
    else if (this.stage === 'laptop') this.resumeDesk();
    else if (this.stage === 'desk') this.desk();
    else this.smallTalk();
  }

  async resumeDesk() {
    await this.faceToFace(async () => { await this.line(HR, 'There you are! Come, let me show you your desk.'); });
    this.stage = 'follow-desk';
    this.lead(SPOT.desk, () => { this.hr.faceTowards(SPOT.deskSeat.x, SPOT.deskSeat.z); this.stage = 'desk'; });
  }

  async smallTalk() {
    const lines = [
      'Settling in okay? Remember: chai at four, stand-up at ten, panic at six.',
      'If anyone troubles you about seats, just smile and move. Or bring them samosas.',
      'Your laptop working fine? If it makes a funny noise, that\'s just the fan… I think.',
      'Did you meet the team? Rohan makes the best playlists. Don\'t tell him I said that.',
    ];
    await this.faceToFace(async () => { await this.line(HR, lines[(Math.random() * lines.length) | 0]); });
  }
}
