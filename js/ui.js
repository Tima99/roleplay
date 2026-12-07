// =====================================================================
//  HUD, loading, error and credits overlays
// =====================================================================
const $ = (id) => document.getElementById(id);

export const UI = {
  setProgress(fraction) {
    const pct = Math.round(Math.min(1, Math.max(0, fraction)) * 100);
    $('loading-bar').style.width = `${pct}%`;
    $('loading-text').textContent = `Loading character model… ${pct}%`;
  },

  setLoadingText(text) { $('loading-text').textContent = text; },

  showGame() {
    $('loading').classList.add('hidden');
    $('error').classList.add('hidden');
    $('hud').classList.remove('hidden');
  },

  showError(message, onRetry) {
    $('loading').classList.add('hidden');
    $('hud').classList.add('hidden');
    $('error-message').textContent = message;
    $('error').classList.remove('hidden');
    $('error-retry').onclick = onRetry;
  },

  setState(state, speed) {
    const el = $('state');
    if (el.dataset.state !== state) { el.dataset.state = state; el.textContent = state; }
    $('speed').textContent = `${speed.toFixed(1)} m/s`;
  },

  setPrompt(text) {
    const el = $('prompt');
    if (el.dataset.text === (text || '')) return;
    el.dataset.text = text || '';
    el.classList.toggle('hidden', !text);
    if (text) el.innerHTML = `<kbd>E</kbd> ${text}`;
  },

  setFps(fps) { $('fps').textContent = `${fps} FPS`; },

  setPointerLocked(locked) { $('lock-hint').classList.toggle('faded', locked); },
  setSound(on) { const el = $('snd'); if (el) el.textContent = on ? 'On' : 'Off'; },

  setCameraMode(mode) {
    $('lock-hint').textContent = mode === 'free'
      ? 'Mouse looks around · camera stays where you turn it · V = follow camera (Esc shows the cursor)'
      : 'Mouse looks around · camera swings behind you as you walk · V = free look (Esc shows the cursor)';
    $('cam-mode').textContent = mode === 'free' ? 'Free look' : 'Follow';
  },

  toggleCredits(force) {
    const el = $('credits');
    const show = force ?? el.classList.contains('hidden');
    el.classList.toggle('hidden', !show);
    if (show && document.pointerLockElement) document.exitPointerLock();
    return show;
  },

  /**
   * Build the customize panel from wardrobe.json.
   * onPick(slot, id) must return a promise; onReset() too.
   */
  buildCustomizer(options, look, onPick, onReset) {
    const body = $('customize-body');
    body.innerHTML = '';
    const swatch = {
      skins: { young_caucasian_male: '#e9c6aa', young_caucasian_male2: '#dcb08e', young_asian_male: '#c9976c', young_african_male: '#6f4a35' },
      eyes: { brown: '#6b4423', blue: '#4f7fb5', green: '#5f8a4f', grey: '#8a9199' },
    };
    const sections = [['outfits', 'outfit', 'Outfit'], ['hair', 'hair', 'Hair'], ['skins', 'skin', 'Skin tone'], ['eyes', 'eyes', 'Eyes'], ['shoes', 'shoes', 'Sneakers']];
    for (const [key, slot, title] of sections) {
      const sec = document.createElement('div');
      sec.className = 'cust-section';
      sec.innerHTML = `<h3>${title}</h3><div class="cust-options"></div>`;
      const wrap = sec.querySelector('.cust-options');
      for (const opt of options[key]) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'chip';
        b.dataset.slot = slot;
        b.dataset.id = opt.id;
        const color = opt.color || swatch[key]?.[opt.id];
        b.innerHTML = (color ? `<span class="dot" style="background:${color}"></span>` : '') + opt.label;
        b.addEventListener('click', async () => {
          if (b.classList.contains('busy')) return;
          b.classList.add('busy');
          try { await onPick(slot, opt.id); } finally { b.classList.remove('busy'); }
          UI.markSelected(look);
        });
        wrap.appendChild(b);
      }
      body.appendChild(sec);
    }
    $('customize-reset').onclick = async () => { await onReset(); UI.markSelected(look); };
    UI.markSelected(look);
  },

  markSelected(look) {
    for (const b of document.querySelectorAll('#customize-body .chip')) {
      b.setAttribute('aria-pressed', String(look[b.dataset.slot] === b.dataset.id));
    }
  },

  toggleCustomizer(force) {
    const el = $('customize');
    const show = force ?? el.classList.contains('hidden');
    el.classList.toggle('hidden', !show);
    if (show && document.pointerLockElement) document.exitPointerLock();
    return show;
  },

  onPromptClick(fn) { $('prompt').addEventListener('click', fn); },

  /** Full-screen white flash; `fn` runs at full white. */
  flashCount: 0,
  async flash(fn) {
    UI.flashCount++;
    const el = $('flash');
    el.classList.add('on');
    await new Promise((r) => setTimeout(r, 180));
    await fn();
    await new Promise((r) => setTimeout(r, 120));
    el.classList.remove('on');
    await new Promise((r) => setTimeout(r, 450));
  },

  toast(text, ms = 2500) {
    const el = $('toast');
    el.textContent = text;
    el.classList.remove('hidden');
    clearTimeout(UI._toastT);
    UI._toastT = setTimeout(() => el.classList.add('hidden'), ms);
  },

  /** Ride indicator (shown while the player is in a lift car): { id, floor, dir: 1 | -1 | 0 } or null. */
  setRide(r) {
    const el = $('ride');
    el.classList.toggle('hidden', !r);
    if (!r) return;
    const key = `${r.id}|${r.floor}|${r.dir}`;
    if (el.dataset.key === key) return;
    el.dataset.key = key;
    const cls = r.dir > 0 ? 'up' : r.dir < 0 ? 'down' : 'stop';
    el.innerHTML = `<span class="ride-arrow ${cls}">${r.dir > 0 ? '▲' : r.dir < 0 ? '▼' : '●'}</span>`
      + `<span class="ride-floor">${r.floor}</span>`
      + `<span class="ride-note">Lift ${r.id}<br>${r.dir > 0 ? 'Going up' : r.dir < 0 ? 'Going down' : 'Stopped'}</span>`;
  },

  keypadOpen: false,
  closeKeypad() {},
  /**
   * Destination board keypad. opts: { title, current (label), maxLabel,
   * submit(n) -> { error } | { ok, display?, hold? }, close() }. n is the typed number (0 = G).
   */
  openKeypad(opts) {
    UI.closeKeypad();   // never two at once
    const panel = $('keypad'), disp = $('kp-display'), msg = $('kp-msg'), keys = $('kp-keys');
    let value = '', done = false;
    const show = () => { disp.textContent = value || '--'; };
    $('kp-title').textContent = opts.title || 'Lift';
    msg.className = 'kp-msg';
    msg.textContent = opts.hint || `Enter your floor: 1–12 or 14–${opts.maxLabel} (there is no 13).`;
    const finish = (r) => {
      if (r.error) { msg.textContent = r.error; msg.className = 'kp-msg err'; value = ''; show(); return; }
      done = true;
      if (r.display) disp.textContent = r.display;
      msg.textContent = r.ok; msg.className = 'kp-msg ok';
      setTimeout(close, r.hold || 900);
    };
    const press = (k) => {
      if (done) return;
      if (k === '⌫') value = value.slice(0, -1);
      else if (k === 'G') value = 'G';
      else if (k === 'GO') {
        if (!value) { msg.textContent = 'Enter a floor number first.'; msg.className = 'kp-msg err'; return; }
        return finish(opts.submit(value === 'G' ? 0 : parseInt(value, 10)));
      } else if (/\d/.test(k)) value = (value === 'G' ? '' : value) + k;
      if (value.length > 2 && value !== 'G') value = value.slice(-2);
      show();
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { close(); return; }
      if (e.key === 'Enter') press('GO');
      else if (e.key === 'Backspace') press('⌫');
      else if (e.key === 'g' || e.key === 'G') press('G');
      else if (/^\d$/.test(e.key)) press(e.key);
      e.stopPropagation();
    };
    // Each keypad closes only itself: a late timer from an earlier keypad must
    // not close a newer one (that left its key listener attached, swallowing
    // every key press).
    let closed = false;
    function close() {
      if (closed) return;
      closed = true;
      window.removeEventListener('keydown', onKey, true);
      if (UI.closeKeypad === close) { UI.keypadOpen = false; panel.classList.add('hidden'); UI.closeKeypad = () => {}; }
      opts.close?.();
    }
    keys.innerHTML = '';
    for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'G', '0', '⌫', 'GO']) {
      const b = document.createElement('button'); b.type = 'button'; b.dataset.key = k;
      b.textContent = k;
      if (k === 'GO') b.className = 'go';
      b.addEventListener('click', () => press(k));
      keys.appendChild(b);
    }
    $('kp-close').onclick = close;
    UI.closeKeypad = close;
    show();
    UI.keypadOpen = true;
    panel.classList.remove('hidden');
    if (document.pointerLockElement) document.exitPointerLock();
    window.addEventListener('keydown', onKey, true);
  },

  init() {
    $('credits-close').addEventListener('click', () => UI.toggleCredits(false));
  },
};
