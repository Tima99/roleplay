// =====================================================================
//  Procedural textures for the tower viewer (no image files needed).
// =====================================================================
import * as THREE from 'three';

export function rng(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let ANISO = 8;
export const setAnisotropy = (a) => { ANISO = a; };

export function canvasTexture(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = ANISO;
  return t;
}

function noise(g, w, h, n, colors, r, s0 = 1, s1 = 2) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = colors[(r() * colors.length) | 0];
    const s = s0 + r() * (s1 - s0);
    g.fillRect(r() * w, r() * h, s, s);
  }
}

/**
 * Office interiors seen through the curtain wall. One texture cell = one
 * facade module (1.5 m) × one floor (4 m); the texture holds 16 × 16 cells.
 * Returns { map, emissive } sharing the same layout: `map` tints the glass
 * by day (blinds, interiors), `emissive` holds the lights for dusk/night.
 */
export function officeTextures(seed = 3) {
  const r = rng(seed);
  const COLS = 16, ROWS = 16, CW = 32, CH = 64;
  const cells = [];
  for (let row = 0; row < ROWS; row++) {
    const rowLit = r() < 0.82;                 // whole floors tend to be lit together
    const warm = r() < 0.3;
    for (let col = 0; col < COLS; col++) {
      cells.push({ lit: rowLit ? r() < 0.88 : r() < 0.12, warm, blind: r(), desk: r(), screen: r() < 0.45 });
    }
  }
  const draw = (night) => (g, w, h) => {
    g.fillStyle = night ? '#000' : '#26323d';
    g.fillRect(0, 0, w, h);
    for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLS; col++) {
      const c = cells[row * COLS + col];
      const x = col * CW, y = row * CH;
      if (night) {
        if (!c.lit) { g.fillStyle = '#05070a'; g.fillRect(x, y, CW, CH); continue; }
        const grad = g.createLinearGradient(0, y, 0, y + CH);
        const top = c.warm ? '#ffe2b0' : '#e6f0ff', mid = c.warm ? '#c79a5e' : '#8fa6c2';
        grad.addColorStop(0, top); grad.addColorStop(0.35, mid); grad.addColorStop(1, '#2b3442');
        g.fillStyle = grad; g.fillRect(x, y + 6, CW, CH - 14);
        g.fillStyle = c.warm ? '#fff3d6' : '#ffffff'; g.fillRect(x + 2, y + 9, CW - 4, 2);   // ceiling light line
        g.fillStyle = '#0d1116'; g.fillRect(x + 3, y + CH - 26, CW - 6, 10);                // desks
        if (c.screen) { g.fillStyle = '#7fd4ff'; g.fillRect(x + 8 + c.desk * 10, y + CH - 32, 7, 5); }
        if (c.desk > 0.6) { g.fillStyle = '#10151b'; g.fillRect(x + 4 + c.desk * 16, y + CH - 40, 6, 18); } // person
      } else {
        // Daytime: mostly the tinted glass itself; interiors and blinds only faintly visible.
        const v = 60 + c.blind * 10;
        g.fillStyle = `rgb(${v - 10},${v + 4},${v + 18})`; g.fillRect(x, y + 6, CW, CH - 14);
        if (c.blind > 0.75) { g.fillStyle = 'rgba(190,195,196,0.22)'; g.fillRect(x, y + 6, CW, (CH - 14) * (0.2 + c.blind * 0.4)); }
      }
      g.fillStyle = night ? '#000' : '#1b2228';
      g.fillRect(x, y, CW, 6); g.fillRect(x, y + CH - 8, CW, 8);      // slab zone
    }
  };
  const map = canvasTexture(COLS * CW, ROWS * CH, draw(false));
  const emissive = canvasTexture(COLS * CW, ROWS * CH, draw(true));
  for (const t of [map, emissive]) t.repeat.set(1 / COLS, 1 / ROWS); // UVs are in modules / floors
  return { map, emissive };
}

/** Double-height lobby interior (seen through the podium glass). */
export function lobbyTexture() {
  return canvasTexture(512, 256, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#fff1d4'); grad.addColorStop(0.25, '#c9a978'); grad.addColorStop(1, '#3a3026');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.fillStyle = '#fffaf0';
    for (let x = 16; x < w; x += 48) g.fillRect(x, 10, 26, 4);
  });
}

export function stoneTexture(seed = 5) {
  const r = rng(seed);
  return canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = '#d8d3c8'; g.fillRect(0, 0, w, h);
    noise(g, w, h, 9000, ['#cfc9bd', '#e0dbd1', '#c8c2b5', '#e6e2da'], r, 1, 3);
    g.fillStyle = 'rgba(90,85,75,0.35)';
    for (let y = 0; y < h; y += 128) g.fillRect(0, y, w, 2);
    for (let y = 0; y < h; y += 128) for (let x = (y / 128) % 2 ? 128 : 0; x < w; x += 256) g.fillRect(x, y, 2, 128);
  });
}

export function pavingTexture(seed = 6) {
  const r = rng(seed);
  return canvasTexture(512, 512, (g, w, h) => {
    const n = 8, s = w / n;
    g.fillStyle = '#6d6a64'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const v = 150 + ((r() * 30) | 0);
      g.fillStyle = `rgb(${v},${v - 3},${v - 8})`;
      g.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
    }
    noise(g, w, h, 6000, ['rgba(0,0,0,0.07)', 'rgba(255,255,255,0.07)'], r, 1, 2);
  });
}

export function grassTexture(seed = 7) {
  const r = rng(seed);
  return canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#4c7633'; g.fillRect(0, 0, w, h);
    noise(g, w, h, 6000, ['#57853b', '#436a2c', '#5f8f42', '#3c6127', '#6a9a49'], r, 1, 3);
  });
}

export function asphaltTexture(seed = 8) {
  const r = rng(seed);
  return canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#34373b'; g.fillRect(0, 0, w, h);
    noise(g, w, h, 9000, ['#3e4145', '#2d3034', '#46494d', '#292b2f'], r, 1, 2);
  });
}

export function deckTexture(seed = 9) {
  const r = rng(seed);
  return canvasTexture(256, 256, (g, w, h) => {
    for (let y = 0; y < h; y += 16) {
      const v = (r() * 30) | 0;
      g.fillStyle = `rgb(${140 + v},${98 + v / 2},${62 + v / 3})`; g.fillRect(0, y, w, 15);
      g.fillStyle = '#4a3020'; g.fillRect(0, y + 15, w, 1);
    }
    noise(g, w, h, 1500, ['rgba(0,0,0,0.08)'], r, 1, 6);
  });
}

export function helipadTexture() {
  return canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = '#3b3f44'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#f2c230'; g.lineWidth = 14;
    g.beginPath(); g.arc(w / 2, h / 2, w * 0.38, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#ffffff'; g.font = `bold ${w * 0.42}px system-ui, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('H', w / 2, h / 2 + 8);
    g.strokeStyle = '#ffffff'; g.lineWidth = 6; g.strokeRect(10, 10, w - 20, h - 20);
  }, { repeat: false });
}

/** Text sign; `glow` true -> white letters on black (for emissive use). */
export function signTexture(text, sub = '', { w = 1024, h = 256, glow = false, bg = '#1a1e23', fg = '#ffffff', accent = '#3fb950' } = {}) {
  return canvasTexture(w, h, (g) => {
    g.fillStyle = glow ? '#000' : bg; g.fillRect(0, 0, w, h);
    g.textBaseline = 'middle';
    const y = h / 2 - (sub ? h * 0.08 : 0);
    g.font = `bold ${h * 0.42}px ui-monospace, monospace`; g.fillStyle = accent;
    g.fillText('</>', w * 0.04, y);
    g.font = `800 ${h * 0.4}px system-ui, sans-serif`; g.fillStyle = fg;
    g.fillText(text, w * 0.26, y);
    if (sub) { g.font = `${h * 0.14}px system-ui, sans-serif`; g.fillStyle = glow ? '#bbbbbb' : '#9aa4ad'; g.fillText(sub, w * 0.265, y + h * 0.3); }
  }, { repeat: false });
}

/** Media wall: code editor + live dashboard look. */
export function mediaTexture(seed = 11) {
  const r = rng(seed);
  return canvasTexture(1024, 256, (g, w, h) => {
    g.fillStyle = '#05080d'; g.fillRect(0, 0, w, h);
    const colors = ['#ff7b72', '#79c0ff', '#d2a8ff', '#7ee787', '#e6edf3', '#ffa657'];
    for (let y = 18, i = 0; y < h - 10; y += 14, i++) {
      let x = 20 + (i % 4) * 16;
      for (let k = 0; k < 3 + (i % 4); k++) { const len = 20 + r() * 60; g.fillStyle = colors[(i + k) % colors.length]; g.fillRect(x, y, len, 6); x += len + 10; }
    }
    g.strokeStyle = '#3fb950'; g.lineWidth = 4; g.beginPath();
    for (let x = 560; x < w - 30; x += 12) g.lineTo(x, h * 0.7 - Math.sin(x * 0.02) * 30 - r() * 40);
    g.stroke();
    for (let i = 0; i < 12; i++) { g.fillStyle = i % 3 ? '#1f6feb' : '#3fb950'; const bh = 20 + r() * 80; g.fillRect(580 + i * 34, h - 20 - bh, 22, bh); }
    g.fillStyle = '#e6edf3'; g.font = 'bold 28px system-ui'; g.fillText('BUILD PASSING · 99.98% UPTIME', 560, 40);
  }, { repeat: false });
}
