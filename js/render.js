'use strict';
/* ============================================================
   Night Shift Lighthouse — js/render.js
   The night scene: canvas sky, sea, sweeping beam, drifting
   fog and rain, distant ships, the cove trader. All motion is
   driven by RUN.clock (real seconds), so the game speed never
   fights the visuals.
   ============================================================ */

const canvas = $id('scene');
const ctx = canvas.getContext('2d');

const SCENE = { w: 0, h: 0, horizonY: 0, lampX: 0, lampY: 0 };

/* ---- static decoration, generated once per resize ------------- */
let stars = [], waveDashes = [], fogBanks = [], rainDrops = [];

function resizeScene() {
  const dpr = window.devicePixelRatio || 1;
  SCENE.w = canvas.clientWidth;
  SCENE.h = canvas.clientHeight;
  canvas.width = Math.round(SCENE.w * dpr);
  canvas.height = Math.round(SCENE.h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  SCENE.horizonY = SCENE.h * 0.55;
  SCENE.lampX = SCENE.w * 0.185;
  SCENE.lampY = SCENE.h * 0.20;

  stars = [];
  for (let i = 0; i < 130; i++) {
    stars.push({ x: Math.random() * SCENE.w, y: Math.random() * SCENE.horizonY * 0.9,
                 r: rand(0.4, 1.4), p: rand(0, Math.PI * 2) });
  }
  waveDashes = [];
  for (let i = 0; i < 70; i++) {
    waveDashes.push({ x: Math.random() * SCENE.w, y: SCENE.horizonY + Math.random() * (SCENE.h - SCENE.horizonY),
                      len: rand(8, 30), p: rand(0, Math.PI * 2), v: rand(4, 14) });
  }
  fogBanks = [];
  for (let i = 0; i < 4; i++) {
    fogBanks.push({ x: Math.random() * SCENE.w, y: SCENE.horizonY - rand(0, 60),
                    r: rand(SCENE.w * 0.18, SCENE.w * 0.35), v: rand(6, 18), a: rand(0.5, 1) });
  }
  rainDrops = [];
  for (let i = 0; i < 90; i++) {
    rainDrops.push({ x: Math.random() * SCENE.w, y: Math.random() * SCENE.h, v: rand(380, 620) });
  }
}

/* Screen position of a ship (CSS pixels), shared with hit-testing. */
function shipScreenPos(sh, scene) {
  const w = (scene || SCENE).w, hy = (scene || SCENE).horizonY;
  const x = (sh.buoy ? 0.78 : sh.x) * w;
  const y = hy - 3;
  return { x, y };
}

/* Where the beam is pointing right now (radians below horizontal, seaward). */
function beamAngle() {
  const speed = 0.35 + (S.beamSpeed || 3) * 0.14;
  return Math.sin(RUN.clock * speed) * 0.55;
}

/* ------------------------------------------------------------
   Draw
   ------------------------------------------------------------ */
function render() {
  const w = SCENE.w, h = SCENE.h, hy = SCENE.horizonY;
  if (!S) return;
  const wInfo = WEATHER_INFO[S.weather] || WEATHER_INFO.Clear;
  const bright = lampBrightness();
  const ang = beamAngle();

  /* --- sky --- */
  const sky = ctx.createLinearGradient(0, 0, 0, hy);
  sky.addColorStop(0, '#04070e');
  sky.addColorStop(0.7, '#0a1322');
  sky.addColorStop(1, '#101d31');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, hy + 1);

  // Stars, dimmed by weather.
  for (const st of stars) {
    const tw = 0.5 + 0.5 * Math.sin(RUN.clock * 0.7 + st.p);
    ctx.globalAlpha = (0.25 + 0.55 * tw) * (1 - wInfo.fog) * 0.8;
    ctx.fillStyle = '#cfe0f5';
    ctx.beginPath();
    ctx.arc(st.x, st.y, st.r, 0, 7);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Moon.
  const mx = w * 0.78, my = h * 0.13;
  const moonGlow = ctx.createRadialGradient(mx, my, 4, mx, my, 90);
  moonGlow.addColorStop(0, 'rgba(214,226,240,' + (0.35 * (1 - wInfo.fog)).toFixed(3) + ')');
  moonGlow.addColorStop(1, 'rgba(214,226,240,0)');
  ctx.fillStyle = moonGlow;
  ctx.fillRect(mx - 90, my - 90, 180, 180);
  ctx.fillStyle = '#d9e4f2';
  ctx.globalAlpha = 0.9 * (1 - wInfo.fog);
  ctx.beginPath(); ctx.arc(mx, my, 16, 0, 7); ctx.fill();
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = '#b9c7dc';
  ctx.beginPath(); ctx.arc(mx - 5, my - 3, 3, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(mx + 4, my + 5, 2, 0, 7); ctx.fill();
  ctx.globalAlpha = 1;

  /* --- sea --- */
  const sea = ctx.createLinearGradient(0, hy, 0, h);
  sea.addColorStop(0, '#0d1a2c');
  sea.addColorStop(0.35, '#08111f');
  sea.addColorStop(1, '#04080f');
  ctx.fillStyle = sea;
  ctx.fillRect(0, hy, w, h - hy);

  // Wave dashes drifting slowly.
  ctx.lineWidth = 1;
  for (const wv of waveDashes) {
    wv.x += wv.v * 0.016;
    if (wv.x > w + 30) wv.x = -30;
    const depth = (wv.y - hy) / (h - hy);
    ctx.globalAlpha = (0.05 + 0.09 * Math.abs(Math.sin(RUN.clock * 0.6 + wv.p))) * (0.4 + depth * 0.8);
    ctx.strokeStyle = '#5f7ea8';
    ctx.beginPath();
    ctx.moveTo(wv.x, wv.y);
    ctx.lineTo(wv.x + wv.len * (0.6 + depth), wv.y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Moon glitter path on the water, when the sky is clear.
  if (wInfo.fog < 0.4) {
    for (let i = 0; i < 26; i++) {
      const gy = hy + 6 + i * ((h - hy) / 30);
      const gx = mx + Math.sin(RUN.clock * 0.9 + i * 1.7) * (6 + i * 2.2);
      ctx.globalAlpha = 0.10 * (1 - i / 30) * (1 - wInfo.fog * 1.4);
      ctx.fillStyle = '#cfe0f5';
      ctx.fillRect(gx, gy, 2 + i * 0.3, 1.4);
    }
    ctx.globalAlpha = 1;
  }

  // The outer shoal: a darker patch with faint foam, right of centre.
  const shx = w * 0.72, shy = hy + (h - hy) * 0.22;
  ctx.fillStyle = 'rgba(3,7,14,0.55)';
  ctx.beginPath();
  ctx.ellipse(shx, shy, w * 0.07, (h - hy) * 0.07, 0, 0, 7);
  ctx.fill();
  for (let i = 0; i < 7; i++) {
    const fa = 0.06 + 0.05 * Math.abs(Math.sin(RUN.clock * 1.2 + i));
    ctx.globalAlpha = fa;
    ctx.fillStyle = '#8fa8c4';
    ctx.fillRect(shx - w * 0.06 + i * w * 0.02, shy - 4 + Math.sin(i * 2.2) * 3, 10, 1.5);
  }
  ctx.globalAlpha = 1;

  /* --- the beam --- */
  if (bright > 0.02) {
    let glow = bright;
    const pulseT = RUN.clock % 0.8;
    if (RUN.answerPulse > 0) glow = pulseT < 0.18 ? 1.8 : 0.15;
    else if (S.mode === 'pulse') glow = 0.4 + bright * 0.9;
    const reach = w * 1.15;
    const spread = 0.045;
    const x2 = SCENE.lampX + Math.cos(ang) * reach;
    const y2 = SCENE.lampY + Math.sin(ang) * reach;
    const grad = ctx.createLinearGradient(SCENE.lampX, SCENE.lampY, x2, y2);
    const a = clamp(0.02 + 0.13 * glow * (0.5 + wInfo.fog), 0, 0.35);
    grad.addColorStop(0, 'rgba(255,205,120,' + a.toFixed(3) + ')');
    grad.addColorStop(1, 'rgba(255,190,90,0)');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(SCENE.lampX, SCENE.lampY);
    ctx.lineTo(x2 - Math.sin(ang) * reach * spread, y2 + Math.cos(ang) * reach * spread);
    ctx.lineTo(x2 + Math.sin(ang) * reach * spread, y2 - Math.cos(ang) * reach * spread);
    ctx.closePath();
    ctx.fill();
    // Warm patch of light where the beam meets the water.
    if (y2 > hy) {
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(x2 * 0.8, clamp(y2, hy + 10, h - 6), 120, 22, 0, 0, 7);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  /* --- the lighthouse --- */
  drawLighthouse(bright);

  /* --- ships on the horizon --- */
  for (const sh of S.ships) drawShip(sh, wInfo);

  /* --- the coastal trader in the cove --- */
  if (S.traderHere) drawTrader();

  /* --- fog --- */
  if (wInfo.fog > 0.02) {
    for (const fb of fogBanks) {
      fb.x += fb.v * 0.016;
      if (fb.x - fb.r > w) fb.x = -fb.r;
      const g = ctx.createRadialGradient(fb.x, fb.y, fb.r * 0.1, fb.x, fb.y, fb.r);
      g.addColorStop(0, 'rgba(148,168,196,' + (0.16 * wInfo.fog * fb.a).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(148,168,196,0)');
      ctx.fillStyle = g;
      ctx.fillRect(fb.x - fb.r, fb.y - fb.r, fb.r * 2, fb.r * 2);
    }
  }

  /* --- rain --- */
  if (wInfo.rain > 0) {
    ctx.strokeStyle = 'rgba(150,175,205,0.35)';
    ctx.lineWidth = 1;
    for (const rd of rainDrops) {
      rd.y += rd.v * 0.016;
      rd.x += rd.v * 0.004;
      if (rd.y > h) { rd.y = -10; rd.x = Math.random() * w; }
      ctx.beginPath();
      ctx.moveTo(rd.x, rd.y);
      ctx.lineTo(rd.x - 2, rd.y + 9);
      ctx.stroke();
    }
  }

  /* --- vignette --- */
  const vig = ctx.createRadialGradient(w / 2, h / 2, h * 0.45, w / 2, h / 2, h * 0.95);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.45)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);
}

/* The tower: banded stone, gallery, glowing lantern room. */
function drawLighthouse(bright) {
  const x = SCENE.lampX, baseY = SCENE.h + 8, topY = SCENE.lampY + 14;
  const halfTop = 11, halfBase = 26;

  // Rock the tower stands on.
  ctx.fillStyle = '#0a101c';
  ctx.beginPath();
  ctx.moveTo(x - 70, baseY);
  ctx.quadraticCurveTo(x - 30, SCENE.h * 0.86, x - 40, SCENE.h * 0.93);
  ctx.lineTo(x + 66, SCENE.h * 0.93);
  ctx.quadraticCurveTo(x + 40, SCENE.h * 0.84, x + 60, baseY);
  ctx.closePath();
  ctx.fill();

  // Tower body with painted bands.
  const tower = ctx.createLinearGradient(x - halfBase, 0, x + halfBase, 0);
  tower.addColorStop(0, '#131c2e');
  tower.addColorStop(0.5, '#1c2942');
  tower.addColorStop(1, '#101828');
  ctx.fillStyle = tower;
  ctx.beginPath();
  ctx.moveTo(x - halfTop, topY);
  ctx.lineTo(x + halfTop, topY);
  ctx.lineTo(x + halfBase, baseY - 10);
  ctx.lineTo(x - halfBase, baseY - 10);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(240,179,80,0.10)';
  const bands = 4;
  for (let i = 0; i < bands; i++) {
    const by = lerp(topY, baseY - 10, (i + 0.55) / bands);
    const bw = lerp(halfTop, halfBase, (i + 0.55) / bands);
    ctx.fillRect(x - bw, by, bw * 2, (baseY - topY) / bands * 0.42);
  }

  // Keeper's cottage huddled at the foot.
  ctx.fillStyle = '#0c1322';
  ctx.fillRect(x + 22, SCENE.h * 0.87, 46, SCENE.h * 0.13 - 6);
  ctx.beginPath();
  ctx.moveTo(x + 18, SCENE.h * 0.87);
  ctx.lineTo(x + 45, SCENE.h * 0.845);
  ctx.lineTo(x + 72, SCENE.h * 0.87);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(240,179,80,' + (0.25 + 0.1 * Math.sin(RUN.clock * 0.5)).toFixed(3) + ')';
  ctx.fillRect(x + 30, SCENE.h * 0.895, 7, 7);

  // Gallery and lantern room.
  ctx.fillStyle = '#0e1626';
  ctx.fillRect(x - halfTop - 5, topY - 4, (halfTop + 5) * 2, 5);
  ctx.fillStyle = '#141f33';
  ctx.fillRect(x - halfTop, topY - 26, halfTop * 2, 22);

  // The lamp itself: glass glowing with brightness, plus halo.
  const lampA = clamp(0.25 + bright * 0.55, 0.12, 1);
  ctx.fillStyle = 'rgba(255,196,100,' + lampA.toFixed(3) + ')';
  ctx.fillRect(x - halfTop + 3, topY - 23, (halfTop - 3) * 2, 16);
  const halo = ctx.createRadialGradient(x, topY - 15, 2, x, topY - 15, 60 + bright * 40);
  halo.addColorStop(0, 'rgba(255,190,90,' + (0.30 * lampA).toFixed(3) + ')');
  halo.addColorStop(1, 'rgba(255,190,90,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(x - 120, topY - 95, 240, 160);

  // Roof.
  ctx.fillStyle = '#0b1220';
  ctx.beginPath();
  ctx.moveTo(x - halfTop - 3, topY - 26);
  ctx.lineTo(x, topY - 38);
  ctx.lineTo(x + halfTop + 3, topY - 26);
  ctx.closePath();
  ctx.fill();
}

/* Draw one vessel: hull silhouette, running lights, signal blinks. */
function drawShip(sh, wInfo) {
  const p = shipScreenPos(sh, SCENE);
  const x = p.x, y = p.y;
  const size = { 'Fishing Skiff': 0.8, 'Trawler': 1, 'Coaster': 1.15,
                 'Cargo Freighter': 1.4, 'Pilot Boat': 0.75, 'Buoy': 0.5 }[sh.type] || 1;

  if (sh.buoy) {
    // Merrow's Buoy: an uncharted green 3-and-3 blink.
    const t = RUN.clock % 4;
    const on = (t < 0.25) || (t >= 0.5 && t < 0.75) || (t >= 1.0 && t < 1.25);
    ctx.fillStyle = '#101b2c';
    ctx.beginPath(); ctx.arc(x, y + 2, 2.5, 0, 7); ctx.fill();
    if (on) {
      const g = ctx.createRadialGradient(x, y, 1, x, y, 14);
      g.addColorStop(0, 'rgba(120,255,170,0.9)');
      g.addColorStop(1, 'rgba(120,255,170,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - 14, y - 14, 28, 28);
    }
    return;
  }

  // Hull silhouette (darker if running without lights).
  const alpha = sh.dark ? 0.35 + 0.15 * Math.sin(sh.wobble) : 0.85;
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#0a111d';
  const L = 11 * size;
  ctx.beginPath();
  ctx.moveTo(x - L, y);
  ctx.lineTo(x + L, y);
  ctx.lineTo(x + L * 0.75, y + 3.5 * size);
  ctx.lineTo(x - L * 0.75, y + 3.5 * size);
  ctx.closePath();
  ctx.fill();
  // Superstructure.
  ctx.fillRect(x - (sh.type === 'Cargo Freighter' ? L * 0.7 : L * 0.25), y - 4 * size, 8 * size, 4 * size);
  ctx.globalAlpha = 1;

  if (sh.dark) return;   // running dark: no lights at all

  // Masthead white light.
  ctx.fillStyle = 'rgba(240,235,210,0.95)';
  ctx.fillRect(x - 1, y - 6 * size, 2, 2);

  // Sidelights depend on heading: red to port, green to starboard.
  const near = clamp((1 - Math.abs(sh.x - 0.5) * 1.6) * wInfo.vis, 0.1, 1);
  ctx.globalAlpha = near;
  ctx.fillStyle = 'rgba(230,90,80,0.9)';   // red
  ctx.fillRect(x + (sh.dir > 0 ? -L : L) - 1, y - 3, 2, 2);
  ctx.fillStyle = 'rgba(110,230,140,0.9)'; // green
  ctx.fillRect(x + (sh.dir > 0 ? L : -L) - 1, y - 3, 2, 2);

  // Signalled vessels blink a white light, three short.
  if (sh.signaled) {
    const t = RUN.clock % 3;
    const on = (t < 0.18) || (t >= 0.36 && t < 0.54) || (t >= 0.72 && t < 0.9);
    if (on) {
      const g = ctx.createRadialGradient(x, y - 8 * size, 1, x, y - 8 * size, 10);
      g.addColorStop(0, 'rgba(255,244,200,0.95)');
      g.addColorStop(1, 'rgba(255,244,200,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - 10, y - 8 * size - 10, 20, 20);
    }
  }
  ctx.globalAlpha = 1;
}

/* The trader, moored in the cove at the bottom-right, lantern lit. */
function drawTrader() {
  const x = SCENE.w * 0.9, y = SCENE.h * 0.9;
  ctx.fillStyle = '#0b1322';
  ctx.beginPath();
  ctx.moveTo(x - 26, y);
  ctx.lineTo(x + 26, y);
  ctx.lineTo(x + 18, y + 5);
  ctx.lineTo(x - 18, y + 5);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(x - 6, y - 6, 14, 6);
  ctx.fillStyle = 'rgba(240,179,80,0.9)';
  ctx.fillRect(x + 4, y - 9, 2.5, 2.5);
  const g = ctx.createRadialGradient(x + 5, y - 8, 1, x + 5, y - 8, 22);
  g.addColorStop(0, 'rgba(255,196,100,0.30)');
  g.addColorStop(1, 'rgba(255,196,100,0)');
  ctx.fillStyle = g;
  ctx.fillRect(x - 17, y - 30, 44, 44);
}
