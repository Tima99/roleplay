// =====================================================================
//  Story UI: dialogue box with choices, incoming phone call, speech
//  bubbles over NPCs, objective tracker, item / milestone banners.
//  All DOM is created here so index.html stays small.
// =====================================================================
import * as THREE from 'three';

const el = (tag, cls, parent, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; parent?.appendChild(e); return e; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class StoryUI {
  constructor() {
    const root = el('div', 'story-ui', document.body);
    root.id = 'story-ui';
    // dialogue
    this.dlg = el('div', 'dlg hidden', root);
    this.dlg.id = 'dialogue';
    const who = el('div', 'dlg-who', this.dlg);
    this.dlgAvatar = el('span', 'dlg-avatar', who);
    this.dlgName = el('b', '', who);
    this.dlgTitle = el('small', '', who);
    this.dlgVia = el('span', 'dlg-via', who);
    this.dlgText = el('p', 'dlg-text', this.dlg);
    this.dlgText.id = 'dlg-text';
    this.dlgChoices = el('div', 'dlg-choices', this.dlg);
    this.dlgChoices.id = 'dlg-choices';
    this.dlgHint = el('div', 'dlg-hint', this.dlg, '<kbd>E</kbd> continue');
    this.dlg.addEventListener('click', (e) => { if (!e.target.closest('button')) this._advance?.(); });
    // phone call
    this.call = el('div', 'call hidden', root);
    this.call.id = 'call';
    // bubbles
    this.bubbleLayer = el('div', 'bubbles', root);
    this.bubbles = new Map();
    // objective
    this.obj = el('div', 'objective hidden', root);
    this.obj.id = 'objective';
    this.objHead = el('div', 'obj-head', this.obj);
    this.objText = el('div', 'obj-text', this.obj);
    this.objDist = el('div', 'obj-dist', this.obj);
    // banners
    this.banner = el('div', 'banner hidden', root);
    this.banner.id = 'banner';
    this.itemBox = el('div', 'item-toast hidden', root);
    this.itemBox.id = 'item-toast';
    this.inv = el('div', 'inventory', root);
    this.inv.id = 'inventory';

    this.open = false;
    this._v = new THREE.Vector3();
    window.addEventListener('keydown', (e) => this.onKey(e), true);
  }

  // ------------------------------------------------------------ keys
  onKey(e) {
    if (this.callPending && (e.code === 'KeyE' || e.code === 'Enter')) { e.stopPropagation(); e.preventDefault(); this.callPending('accept'); return; }
    if (!this.open) return;
    if (e.code === 'KeyE' || e.code === 'Enter') { e.stopPropagation(); e.preventDefault(); if (!e.repeat) this._advance?.(); return; }
    const n = /^Digit([1-9])$/.exec(e.code);
    if (n && this._choose) { e.stopPropagation(); e.preventDefault(); this._choose(Number(n[1]) - 1); }
  }

  // ------------------------------------------------------------ dialogue
  /**
   * Show a line. Resolves when the player continues (E / Enter / click).
   * @param {object} who { name, title, avatar, via } via: 'phone' for calls
   */
  say(who, text) {
    this.showDialogue(who);
    this.dlgChoices.innerHTML = '';
    this.dlgHint.style.visibility = 'visible';
    return new Promise((resolve) => {
      let shown = 0, done = false;
      const full = String(text);
      const tick = () => {
        if (done) return;
        shown = Math.min(full.length, shown + 2);
        this.dlgText.textContent = full.slice(0, shown);
        if (shown < full.length) this._typeT = setTimeout(tick, 22);
      };
      tick();
      this._choose = null;
      this._advance = () => {
        if (shown < full.length) { shown = full.length; clearTimeout(this._typeT); this.dlgText.textContent = full; return; }
        done = true; this._advance = null; resolve();
      };
    });
  }

  /** Show a line with numbered choices. Resolves with the chosen index. */
  choose(who, text, options) {
    this.showDialogue(who);
    clearTimeout(this._typeT);
    this.dlgText.textContent = text || '';
    this.dlgHint.style.visibility = 'hidden';
    this.dlgChoices.innerHTML = '';
    return new Promise((resolve) => {
      const pick = (i) => { if (i < 0 || i >= options.length) return; this._choose = null; this._advance = null; this.dlgChoices.innerHTML = ''; resolve(i); };
      options.forEach((o, i) => {
        const b = el('button', 'dlg-choice', this.dlgChoices, `<kbd>${i + 1}</kbd> ${esc(o)}`);
        b.type = 'button';
        b.addEventListener('click', () => pick(i));
      });
      this._choose = pick;
      this._advance = null;
    });
  }

  showDialogue(who) {
    this.open = true;
    this.dlg.classList.remove('hidden');
    this.dlg.classList.toggle('phone', who.via === 'phone');
    this.dlgAvatar.textContent = who.avatar || '🙂';
    this.dlgAvatar.style.background = who.color || '#30363d';
    this.dlgName.textContent = who.name;
    this.dlgTitle.textContent = who.title || '';
    this.dlgVia.textContent = who.via === 'phone' ? '📞 on call' : '';
    if (document.pointerLockElement && this.dlgChoices.childElementCount) document.exitPointerLock();
  }

  closeDialogue() {
    this.open = false; this._advance = null; this._choose = null; clearTimeout(this._typeT);
    this.dlg.classList.add('hidden');
  }

  // ------------------------------------------------------------ phone call
  /** Ring until accepted. Resolves 'accept'. */
  ring(caller) {
    this.call.innerHTML = `<div class="call-avatar" style="background:${caller.color}">${caller.avatar}</div>
      <div class="call-info"><small>Incoming call…</small><b>${esc(caller.name)}</b><span>${esc(caller.title)}</span></div>
      <button type="button" class="call-accept"><kbd>E</kbd> Answer</button>`;
    this.call.classList.remove('hidden');
    this.ringing = true;
    this.playRingtone();
    return new Promise((resolve) => {
      const done = (r) => { this.callPending = null; this.ringing = false; this.stopRingtone(); this.call.classList.add('hidden'); resolve(r); };
      this.callPending = done;
      this.call.querySelector('.call-accept').addEventListener('click', () => done('accept'));
    });
  }

  playRingtone() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.audio = this.audio || new AC();
      const ctx = this.audio;
      if (ctx.state === 'suspended') ctx.resume();
      const gain = ctx.createGain(); gain.gain.value = 0; gain.connect(ctx.destination);
      const o1 = ctx.createOscillator(), o2 = ctx.createOscillator();
      o1.frequency.value = 880; o2.frequency.value = 1320; o1.type = o2.type = 'sine';
      o1.connect(gain); o2.connect(gain); o1.start(); o2.start();
      const t0 = ctx.currentTime;
      for (let k = 0; k < 30; k++) {          // "ring-ring … ring-ring" for up to ~60 s
        const t = t0 + k * 2;
        for (const s of [0, 0.4]) { gain.gain.setValueAtTime(0.06, t + s); gain.gain.setValueAtTime(0, t + s + 0.28); }
      }
      this.ringNodes = [o1, o2, gain];
    } catch { /* no audio: the call screen is enough */ }
  }

  stopRingtone() {
    if (!this.ringNodes) return;
    try { this.ringNodes[0].stop(); this.ringNodes[1].stop(); this.ringNodes[2].disconnect(); } catch { /* already stopped */ }
    this.ringNodes = null;
  }

  // ------------------------------------------------------------ bubbles
  /**
   * Speech bubbles over NPC heads.
   * @param {Array} npcs NPCs with `.speech` and `.root`
   */
  renderBubbles(npcs, camera) {
    const seen = new Set();
    const w = window.innerWidth, h = window.innerHeight;
    for (const n of npcs) {
      if (!n.speech || !n.speech.text || !n.root.visible || n.distance > 18 || !n.visible) continue;
      seen.add(n);
      let b = this.bubbles.get(n);
      if (!b) { b = el('div', 'bubble', this.bubbleLayer); this.bubbles.set(n, b); }
      if (b._text !== n.speech.text) { b._text = n.speech.text; b.innerHTML = `<b>${esc(n.firstName || n.name)}</b>${esc(n.speech.text)}`; }
      n.root.getWorldPosition(this._v); this._v.y += n.seatPhase ? 1.45 : 2.05;
      this._v.project(camera);
      const on = this._v.z < 1 && Math.abs(this._v.x) < 1.1 && Math.abs(this._v.y) < 1.1;
      b.style.display = on ? '' : 'none';
      if (on) b.style.transform = `translate(${(this._v.x * 0.5 + 0.5) * w}px, ${(-this._v.y * 0.5 + 0.5) * h}px) translate(-50%, -100%)`;
    }
    for (const [n, b] of this.bubbles) if (!seen.has(n)) { b.remove(); this.bubbles.delete(n); }
  }

  // ------------------------------------------------------------ objective / banners
  setObjective(head, text) {
    if (!text) { this.obj.classList.add('hidden'); return; }
    this.obj.classList.remove('hidden');
    this.objHead.textContent = head;
    if (this.objText.textContent !== text) { this.objText.textContent = text; this.obj.classList.remove('pulse'); void this.obj.offsetWidth; this.obj.classList.add('pulse'); }
  }

  setDistance(m) { this.objDist.textContent = m == null ? '' : `${m < 10 ? m.toFixed(1) : Math.round(m)} m`; }

  showBanner(kicker, title, sub, ms = 6000) {
    this.banner.innerHTML = `<small>${esc(kicker)}</small><h2>${esc(title)}</h2><p>${esc(sub)}</p>`;
    this.banner.classList.remove('hidden');
    clearTimeout(this._bannerT);
    this._bannerT = setTimeout(() => this.banner.classList.add('hidden'), ms);
  }

  showItem(icon, name, sub) {
    this.itemBox.innerHTML = `<span class="item-icon">${icon}</span><div><small>Received</small><b>${esc(name)}</b><span>${esc(sub)}</span></div>`;
    this.itemBox.classList.remove('hidden');
    clearTimeout(this._itemT);
    this._itemT = setTimeout(() => this.itemBox.classList.add('hidden'), 4200);
  }

  setInventory(items) {
    this.inv.innerHTML = items.map((i) => `<span class="inv-item" title="${esc(i.name)}">${i.icon}</span>`).join('');
  }
}
