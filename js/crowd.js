// =====================================================================
//  Crowd: the people on each level and what they do.
//
//  Routines
//    worker  — owns a desk. Works there, takes coffee/lounge breaks, comes
//              back. Can start "away" (on a break).
//    wander  — strolls between points of interest, may sit on a favourite
//              sofa seat for a while.
//    loop    — walks/jogs a fixed loop (campus).
//    seated  — sits on a seat the whole time (visitors, bench).
//    static  — stands in place (chatting pair, phone call, texting).
//    script  — driven by the story (HR).
//
//  Seats: a seat may have an owner (seat.owner = NPC). If the player sits on
//  someone's desk or favourite sofa spot, the owner comes back after a
//  while and asks for it — sharply if they're strangers, casually if
//  they're friends — and the player has to stand up. Talking to people a
//  few times (E) makes them friends; friendships are saved.
// =====================================================================
import * as THREE from 'three';
import { NavGrid } from './nav.js';

const FRIENDS_KEY = 'devlife.friends.v1';
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[(Math.random() * arr.length) | 0];

const SCOLD_DESK = [
  'Excuse me! That\'s my desk. My stuff is literally right there.',
  'Umm, hello? You\'re in my seat. Can I have it back, please?',
  'That desk is taken. It\'s mine. Since 2019.',
  'Sorry, but this is my place. Please find your own desk.',
];
const SCOLD_SOFA = [
  'That\'s my thinking spot. Do you mind?',
  'Hey, I always sit there. Can you move, please?',
];
const CASUAL = [
  'Haha, warming my seat for me? Thanks, buddy. My turn now!',
  'Comfy, right? Okay, scoot, I have a stand-up in five minutes.',
  'Oye, seat thief! Just kidding. Can I get it back?',
];
const CHAT_FIRST = (n) => [`Hi! I'm ${n.firstName}, ${n.title}. You're the new joiner, right? Welcome!`,
  `Oh hey, new face! ${n.firstName}. I work on ${n.team || 'the platform team'}.`];
const CHAT_AGAIN = [
  'Have you tried the masala chai from the pantry? Dangerous. Very addictive.',
  'Deploys on Friday? Never. That\'s the first rule here.',
  'If the build fails, it\'s always the cache. Always.',
  'Lunch at one? The cafeteria has biryani on Wednesdays.',
  'Don\'t sit at Vikram\'s spot on the sofa. Trust me.',
  'Stand-up was supposed to be 15 minutes. It was 50.',
];
const CHAT_FRIEND = [
  'There\'s my favourite new joiner! Chai later?',
  'Hey friend! Need help setting up your laptop?',
  'Ping me if you get stuck. Seriously, anytime.',
];

export class Crowd {
  constructor({ ui, toast }) {
    this.ui = ui;            // StoryUI (bubbles)
    this.toast = toast;      // (text, ms) => void
    this.levels = new Map(); // level -> { npcs, nav, pois }
    this.friends = this.loadFriends();
    this.chatCooldown = new Map();
    this.time = 0;              // game time (s), for chat cooldowns
    this.onFriend = null;
  }

  loadFriends() { try { return JSON.parse(localStorage.getItem(FRIENDS_KEY) || '{}'); } catch { return {}; } }
  saveFriends() { try { localStorage.setItem(FRIENDS_KEY, JSON.stringify(this.friends)); } catch { /* private mode */ } }
  isFriend(npc) { return (this.friends[npc.name] || 0) >= 3; }

  /** Register a level: nav grid bounds and points of interest. */
  register(level, { bounds, pois = [] }) {
    const nav = new NavGrid(level.collision, { ...bounds, y: level.floorY });
    this.levels.set(level, { npcs: [], nav, pois });
    return nav;
  }

  get(level) { return this.levels.get(level); }

  /** Add an NPC with a routine to a level. Adds a "Talk to …" action for named people. */
  add(level, npc, routine = { type: 'static' }) {
    const L = this.levels.get(level);
    npc.routine = routine;
    npc.brain = { state: 'start', t: 0 };
    npc.level = level;
    L.npcs.push(npc);
    if (routine.desk) routine.desk.owner = npc;
    if (routine.favourite) routine.favourite.owner = npc;
    if (npc.name && routine.type !== 'script' && routine.chat !== false) {
      level.actions.push({
        id: 'npc-talk', npc,
        get pos() { return npc.root.position; },
        radius: 1.5,
        get label() { return `Talk to ${npc.firstName}`; },
        enabled: () => npc.enabled && npc.root.visible && npc.brain.state !== 'reclaim' && npc.brain.state !== 'scold',
      });
    }
    this.startRoutine(npc);
    return npc;
  }

  // ------------------------------------------------------------ routines
  startRoutine(npc) {
    const r = npc.routine;
    if (r.type === 'worker' && !r.desk) r.type = 'wander';
    if (r.type === 'seated' && !r.seat) r.type = 'static';
    npc.idleClip = r.idleClip || 'idle';
    switch (r.type) {
      case 'worker':
        if (r.away) { npc.brain = { state: 'break', t: rand(10, 40) }; npc.play(npc.idleClip, 0); }
        else { npc.sitAt(r.desk, { instant: true }); npc.brain = { state: 'seated', t: rand(r.breakMin ?? 70, r.breakMax ?? 160) }; }
        break;
      case 'seated':
        npc.sitAt(r.seat, { instant: true }); npc.brain = { state: 'seated', t: Infinity };
        break;
      case 'loop':
        npc.brain = { state: 'loop', i: 0 };
        break;
      case 'wander':
        npc.brain = { state: 'pause', t: rand(2, 8) }; npc.play(npc.idleClip, 0);
        break;
      default:
        npc.brain = { state: 'static', t: rand(4, 9) }; npc.play(npc.idleClip, 0);
        if (r.faceAt) { npc.faceTowards(r.faceAt.x, r.faceAt.z); npc.yaw = npc.targetYaw; }
    }
  }

  goTo(npc, target, onArrive, speed = 1.3) {
    const L = this.levels.get(npc.level);
    const path = L.nav.find(npc.position.x, npc.position.z, target.x, target.z);
    if (!path) { onArrive?.(); return false; }
    return npc.walk(path, { speed, onArrive });
  }

  /** A point of interest that isn't the NPC's own position. */
  randomPoi(npc) {
    const L = this.levels.get(npc.level);
    const pois = npc.routine.pois || L.pois;
    if (!pois.length) return null;
    return pick(pois);
  }

  think(npc, dt, ctx) {
    const b = npc.brain, r = npc.routine;
    b.t -= dt;
    switch (b.state) {
      case 'seated':
        if (b.t <= 0 && r.type === 'worker') {
          b.state = 'standing';
          npc.standUp(() => {
            const poi = this.randomPoi(npc);
            b.state = 'toBreak';
            if (!poi) { b.state = 'break'; b.t = rand(15, 30); return; }
            this.goTo(npc, poi.pos, () => { b.state = 'break'; b.t = rand(18, 45); if (poi.yaw !== undefined) npc.targetYaw = poi.yaw; npc.idleClip = poi.clip || pick(['idle', 'texting', 'idle']); npc.play(npc.idleClip); });
          });
        }
        break;
      case 'break':
        if (b.t <= 0 && r.type === 'worker') this.returnToDesk(npc);
        break;
      case 'loop': {
        if (!npc.path) {
          const pts = r.points;
          const seq = [];
          for (let k = 0; k < pts.length; k++) seq.push(pts[(b.i + k) % pts.length]);
          npc.moveClip = r.clip || 'walk';
          npc.walk(seq, { speed: r.speed || 1.3, onArrive: () => { b.i = 0; } });
        }
        break;
      }
      case 'pause':
        if (b.t <= 0 && r.type === 'wander') {
          // sometimes sit on the favourite seat, otherwise stroll to a point of interest
          if (r.favourite && Math.random() < 0.45 && !r.favourite.occupant && ctx.playerSeat !== r.favourite) {
            b.state = 'toSeat';
            this.goTo(npc, r.favourite.stand, () => {
              if (ctx.playerSeat === r.favourite) { this.startReclaim(npc, r.favourite, ctx, true); return; }
              if (r.favourite.occupant) { b.state = 'pause'; b.t = 3; return; }
              npc.sitAt(r.favourite, { onSeated: () => { b.state = 'sofa'; b.t = rand(20, 40); } });
            });
          } else {
            const poi = this.randomPoi(npc);
            if (!poi) { b.t = 5; break; }
            b.state = 'stroll';
            npc.idleClip = 'idle';
            this.goTo(npc, poi.pos, () => { b.state = 'pause'; b.t = rand(6, 16); if (poi.yaw !== undefined) npc.targetYaw = poi.yaw; npc.idleClip = poi.clip || pick(['idle', 'texting']); npc.play(npc.idleClip); });
          }
        }
        break;
      case 'sofa':
        if (b.t <= 0) { b.state = 'standing'; npc.standUp(() => { b.state = 'pause'; b.t = 1; }); }
        break;
      case 'static':
        if (r.waveNear && npc.distance < 7 && !b.waved) {
          b.waved = true; npc.faceTowards(ctx.player.position.x, ctx.player.position.z); npc.lookAtPlayer = 4; npc.wave(2.4);
          if (r.lines) npc.say(pick(r.lines), 3.5);
          b.t = 6;
        }
        if (r.waveNear && npc.distance > 14) b.waved = false;
        if (r.waveNear) break;
        if (b.t <= 0) {
          b.t = rand(5, 10);
          if (r.lines && npc.distance < 16) npc.say(pick(r.lines), 3.2, { gesture: r.gesture !== false });
          if (r.faceAt) npc.faceTowards(r.faceAt.x, r.faceAt.z);
        }
        break;
      case 'scold':
        if (b.t <= 0 && !b.forced) { b.forced = true; ctx.player.forceStand(); }
        if (b.forced && ctx.player.mode !== 'seat' && ctx.player.position.distanceTo(b.seat.stand) <= 0.6) {
          b.wait = (b.wait || 0) + dt;                       // he's still standing in the way
          if (b.wait > 4) { b.wait = 0; npc.say(pick(['Excuse me…', 'Can I…? Thanks.', 'Just need to get to my seat.']), 2.5); }
        }
        if (b.forced && (ctx.player.mode !== 'seat') && ctx.player.position.distanceTo(b.seat.stand) > 0.6) {
          npc.lookAtPlayer = 2;
          const seat = b.seat;
          b.state = 'sitting';
          npc.sitAt(seat, { onSeated: () => {
            if (r.type === 'worker') npc.brain = { state: 'seated', t: rand(r.breakMin ?? 70, r.breakMax ?? 160) };
            else npc.brain = { state: 'sofa', t: rand(25, 45) };
          } });
        }
        break;
    }
  }

  returnToDesk(npc) {
    const r = npc.routine, b = npc.brain;
    b.state = 'toDesk';
    npc.idleClip = 'idle';
    this.goTo(npc, r.desk.stand, () => {
      if (this._ctx?.playerSeat === r.desk) { this.startReclaim(npc, r.desk, this._ctx, true); return; }
      if (r.desk.occupant && r.desk.occupant !== npc) { b.state = 'break'; b.t = 10; return; }
      npc.sitAt(r.desk, { onSeated: () => { npc.brain = { state: 'seated', t: rand(r.breakMin ?? 70, r.breakMax ?? 160) }; } });
    });
  }

  /** Owner heads back to the seat the player took; on arrival asks for it. */
  startReclaim(npc, seat, ctx, arrived = false) {
    const b = npc.brain;
    const ask = () => {
      const friend = this.isFriend(npc);
      const line = friend ? pick(CASUAL) : pick(seat.kind === 'desk' ? SCOLD_DESK : SCOLD_SOFA);
      npc.faceTowards(ctx.player.position.x, ctx.player.position.z);
      npc.lookAtPlayer = 6;
      npc.say(line, 4, { gesture: true, expression: friend ? 'happy' : 'focused' });
      this.toast?.(`${npc.firstName}: “${line}”`, 4200);
      npc.brain = { state: 'scold', t: 2.6, seat, forced: false };
    };
    if (arrived) { ask(); return; }
    b.state = 'reclaim';
    const go = () => this.goTo(npc, seat.stand, () => { if (ctx.player.mode === 'seat' && ctx.player.seat === seat) ask(); else this.returnToSeatOrPause(npc, seat); }, 1.5);
    if (npc.seatPhase) npc.standUp(go); else go();
  }

  returnToSeatOrPause(npc, seat) {
    if (npc.routine.type === 'worker' && seat === npc.routine.desk) npc.sitAt(seat, { onSeated: () => { npc.brain = { state: 'seated', t: rand(70, 160) }; } });
    else npc.brain = { state: 'pause', t: 3 };
  }

  // ------------------------------------------------------------ chat
  /** The player talks to an NPC (E). */
  chat(npc, player) {
    const now = this.time;
    const first = !this.friends[npc.name];
    const friend = this.isFriend(npc);
    const line = first ? pick(CHAT_FIRST(npc)) : friend ? pick(CHAT_FRIEND) : pick(CHAT_AGAIN);
    if (!npc.seatPhase && !npc.path) npc.faceTowards(player.position.x, player.position.z);
    npc.lookAtPlayer = 5;
    npc.say(line, 4.5, { gesture: !npc.seatPhase && !npc.path, expression: 'friendly' });
    if (now - (this.chatCooldown.get(npc.name) || -99) > 20 || first) {
      this.chatCooldown.set(npc.name, now);
      this.friends[npc.name] = (this.friends[npc.name] || 0) + 1;
      this.saveFriends();
      if (this.friends[npc.name] === 3) { this.toast?.(`🤝 You and ${npc.firstName} are now friends`, 3600); this.onFriend?.(npc); }
    }
  }

  // ------------------------------------------------------------ frame
  /**
   * @param {object} ctx { player, playerHead, frustum, isPlayerSeat(seat) }
   */
  update(dt, level, ctx, alsoLevels = []) {
    this.time += dt;
    const L = this.levels.get(level);
    const playerSeat = ctx.player.mode === 'seat' ? ctx.player.seat : null;
    ctx.playerSeat = playerSeat;
    this._ctx = ctx;
    if (L) {
      // someone's seat taken by the player: the owner comes after a while
      const seated = playerSeat && ctx.player.seatPhase === 'seated' ? playerSeat : null;
      if (seated !== this.takenSeat) { this.takenSeat = seated; this.takenFor = 0; this.takenDelay = rand(7, 13); }
      if (seated && seated.owner && L.npcs.includes(seated.owner) && !ctx.isPlayerSeat?.(seated)) {
        this.takenFor += dt;
        const o = seated.owner, st = o.brain.state;
        if (this.takenFor > this.takenDelay && !['reclaim', 'scold', 'sitting', 'standing'].includes(st)) this.startReclaim(o, seated, ctx);
      }
      for (const n of L.npcs) {
        if (n.routine.type !== 'script') this.think(n, dt, ctx);
        n.update(dt, ctx.player.position, ctx.playerHead, ctx.frustum);
      }
      this.ui?.renderBubbles(L.npcs, ctx.camera);
    }
    // other levels seen from here (the campus through the lobby glass): animate only
    for (const other of alsoLevels) {
      const O = this.levels.get(other);
      if (!O || O === L) continue;
      for (const n of O.npcs) { if (n.routine.type !== 'script') this.think(n, dt, { ...ctx, player: FAR_PLAYER, playerSeat: null }); n.update(dt, FAR, ctx.playerHead, ctx.frustum); }
    }
  }
}

const FAR = new THREE.Vector3(1e5, 0, 1e5);
const FAR_PLAYER = { position: FAR, mode: 'move', seat: null, forceStand() {} };
