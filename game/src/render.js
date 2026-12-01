// Emberfall Vale — everything the eye sees. One canvas, one camera that follows
// Wren, a lighting pass that turns the vale dark at night and warm around fire,
// and a HUD drawn in the same hand-painted style as the world.
import {
  VIEW_W, VIEW_H, WORLD_W, WORLD_H, PLAYER_RADIUS, FIRE_LIGHT_RADIUS,
  TORCH_LIGHT_RADIUS, ITEM_ORDER, ITEM_LABEL, ITEM_COLOR, COSTS, DAY_SECONDS,
  DAY_FRACTION, DUSK_FRACTION, NIGHT_FRACTION,
} from './config.js';
import { daylight, phaseOf, PHASE, nearestLitFire, scoreOf, isNight } from './world.js';

let lightCanvas = null;

function camOf(s) {
  const p = s.player;
  return {
    x: Math.max(0, Math.min(WORLD_W - VIEW_W, p.x - VIEW_W / 2)),
    y: Math.max(0, Math.min(WORLD_H - VIEW_H, p.y - VIEW_H / 2)),
  };
}

export function cameraOf(s) { return camOf(s); }

// ---- shapes ----------------------------------------------------------------

function heart(ctx, x, y, size, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y + size * 0.35);
  ctx.bezierCurveTo(x - size, y - size * 0.5, x - size * 0.45, y - size * 1.1, x, y - size * 0.35);
  ctx.bezierCurveTo(x + size * 0.45, y - size * 1.1, x + size, y - size * 0.5, x, y + size * 0.35);
  ctx.fill();
}

function flame(ctx, x, y, size, t, seed) {
  const wob = Math.sin(t * 9 + seed * 7) * size * 0.12;
  ctx.fillStyle = '#f2701d';
  ctx.beginPath();
  ctx.moveTo(x - size * 0.55 + wob, y);
  ctx.quadraticCurveTo(x - size * 0.4, y - size * 1.1, x + wob * 0.5, y - size * 1.5);
  ctx.quadraticCurveTo(x + size * 0.45, y - size * 1.0, x + size * 0.55 + wob, y);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffd23c';
  ctx.beginPath();
  ctx.moveTo(x - size * 0.3, y);
  ctx.quadraticCurveTo(x - size * 0.2, y - size * 0.7, x, y - size * 0.95);
  ctx.quadraticCurveTo(x + size * 0.25, y - size * 0.6, x + size * 0.3, y);
  ctx.closePath(); ctx.fill();
}

function pineTree(ctx, x, y, scale, shake, seed) {
  const lean = shake > 0 ? Math.sin(shake * 40) * 3 : 0;
  ctx.save();
  ctx.translate(x + lean, y);
  ctx.fillStyle = '#6b4a2b';
  ctx.fillRect(-4 * scale, -14 * scale, 8 * scale, 16 * scale);
  const greens = ['#2e6b34', '#357a3c', '#3f8a45'];
  for (let i = 0; i < 3; i += 1) {
    const w = (34 - i * 9) * scale;
    const top = -14 * scale - i * 16 * scale;
    ctx.fillStyle = greens[i];
    ctx.beginPath();
    ctx.moveTo(-w / 2, top + 18 * scale);
    ctx.lineTo(0, top - 6 * scale);
    ctx.lineTo(w / 2, top + 18 * scale);
    ctx.closePath(); ctx.fill();
  }
  // Chop flash — a sharp yellow-white starburst at the trunk while the tree
  // shakes, so a hit pops even on a small thumbnail.
  if (shake > 0) {
    const a = Math.min(1, shake / 0.25);
    ctx.fillStyle = `rgba(255,210,60,${0.35 * a})`;
    ctx.beginPath(); ctx.arc(0, -8 * scale, 18 * scale, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgba(255,250,220,${0.95 * a})`;
    ctx.lineWidth = 3 * scale;
    ctx.lineCap = 'round';
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      ctx.beginPath();
      ctx.moveTo(dx * 4 * scale, -8 * scale + dy * 4 * scale);
      ctx.lineTo(dx * 12 * scale, -8 * scale + dy * 12 * scale);
      ctx.stroke();
    }
  }
  ctx.fillStyle = '#e8b23c';
  for (let i = 0; i < 3; i += 1) {
    const a = seed * 20 + i * 2.1;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * 9 * scale, -22 * scale - i * 12 * scale, 2.2 * scale, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function rock(ctx, x, y, scale, shake, seed) {
  ctx.save();
  ctx.translate(x + (shake > 0 ? Math.sin(shake * 40) * 2 : 0), y);
  ctx.fillStyle = '#8b9096';
  ctx.beginPath();
  ctx.moveTo(-20 * scale, 4 * scale);
  ctx.lineTo(-14 * scale, -16 * scale);
  ctx.lineTo(2 * scale, -22 * scale);
  ctx.lineTo(18 * scale, -10 * scale);
  ctx.lineTo(20 * scale, 4 * scale);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#a9adb2';
  ctx.beginPath();
  ctx.moveTo(-14 * scale, -16 * scale);
  ctx.lineTo(2 * scale, -22 * scale);
  ctx.lineTo(10 * scale, -8 * scale);
  ctx.lineTo(-6 * scale, -6 * scale);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#6f747a';
  ctx.beginPath(); ctx.arc(6 * scale, -4 * scale, 3 * scale, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function berryBush(ctx, x, y, scale, hasBerries, shake) {
  ctx.save();
  ctx.translate(x + (shake > 0 ? Math.sin(shake * 40) * 2 : 0), y);
  ctx.fillStyle = '#2f7a33';
  ctx.beginPath(); ctx.arc(-10 * scale, -8 * scale, 12 * scale, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(8 * scale, -12 * scale, 13 * scale, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(0, -18 * scale, 12 * scale, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#3f9a45';
  ctx.beginPath(); ctx.arc(-4 * scale, -10 * scale, 9 * scale, 0, Math.PI * 2); ctx.fill();
  if (hasBerries) {
    ctx.fillStyle = '#d84a6a';
    for (const [bx, by] of [[-12, -8], [4, -20], [12, -10], [-2, -4], [9, -2]]) {
      ctx.beginPath(); ctx.arc(bx * scale, by * scale, 3.4 * scale, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

function houndShape(ctx, x, y, faceAng, flash, seed, t) {
  const bob = Math.sin(t * 10 + seed * 9) * 2;
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.rotate(faceAng);
  ctx.fillStyle = flash > 0 ? '#cfc4ff' : '#241d3a';
  ctx.beginPath(); ctx.ellipse(0, 0, 24, 13, 0, 0, Math.PI * 2); ctx.fill(); // body
  ctx.beginPath(); ctx.ellipse(-22, 0, 10, 6, 0.5, 0, Math.PI * 2); ctx.fill(); // tail
  ctx.beginPath(); ctx.arc(24, 0, 11, 0, Math.PI * 2); ctx.fill(); // head
  ctx.beginPath(); ctx.moveTo(18, -9); ctx.lineTo(22, -20); ctx.lineTo(27, -8); ctx.closePath(); ctx.fill(); // ear
  ctx.beginPath(); ctx.moveTo(24, -8); ctx.lineTo(29, -19); ctx.lineTo(33, -7); ctx.closePath(); ctx.fill();
  // Glowing eyes — the first thing you see of them in the dark. A halo plus a
  // hot core, so they read at contact-sheet size, not just full screen.
  ctx.fillStyle = 'rgba(255,77,77,0.35)';
  ctx.beginPath(); ctx.arc(28, -4, 7, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(28, 4, 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ff2d2d';
  ctx.beginPath(); ctx.arc(28, -4, 3.4, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(28, 4, 3.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffd23c';
  ctx.beginPath(); ctx.arc(28, -4, 1.4, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(28, 4, 1.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#241d3a';
  ctx.beginPath(); ctx.ellipse(14, -8, 3, 7, 0.4, 0, Math.PI * 2); ctx.fill(); // legs
  ctx.beginPath(); ctx.ellipse(14, 8, 3, 7, -0.4, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(-12, -8, 3, 7, 0.4, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(-12, 8, 3, 7, -0.4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function playerShape(ctx, p, t) {
  const bob = p.moving ? Math.sin(t * 12) * 2.5 : Math.sin(t * 2) * 1;
  ctx.save();
  ctx.translate(p.x, p.y + bob * 0.4);
  // Soft shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath(); ctx.ellipse(0, 12, 15, 6, 0, 0, Math.PI * 2); ctx.fill();
  // Cloak.
  ctx.fillStyle = p.hurtT > 0 && Math.floor(t * 14) % 2 === 0 ? '#c94a4a' : '#2e7f7a';
  ctx.beginPath();
  ctx.moveTo(0, -16);
  ctx.quadraticCurveTo(14, -6, 13, 12);
  ctx.quadraticCurveTo(0, 17, -13, 12);
  ctx.quadraticCurveTo(-14, -6, 0, -16);
  ctx.fill();
  // Hood and face.
  ctx.fillStyle = '#256b66';
  ctx.beginPath(); ctx.arc(0, -12, 9, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f2c9a0';
  ctx.beginPath(); ctx.arc(p.faceX * 3, -12 + p.faceY * 3, 5.5, 0, Math.PI * 2); ctx.fill();
  // Ember satchel.
  ctx.fillStyle = '#f2b13c';
  ctx.beginPath(); ctx.arc(-8, 2, 3.5, 0, Math.PI * 2); ctx.fill();
  // Hatchet, swinging.
  const swing = p.swingT > 0 ? (1 - p.swingT / 0.34) : 0;
  const baseAng = Math.atan2(p.faceY, p.faceX);
  const ang = swing > 0 ? baseAng - 1.6 + swing * 2.6 : baseAng - 0.5;
  ctx.save();
  ctx.translate(Math.cos(baseAng) * 10, Math.sin(baseAng) * 10);
  ctx.rotate(ang);
  ctx.strokeStyle = '#6b4a2b'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(16, 0); ctx.stroke();
  ctx.fillStyle = '#c8ccd2';
  ctx.beginPath(); ctx.moveTo(16, -6); ctx.lineTo(24, 0); ctx.lineTo(16, 6); ctx.closePath(); ctx.fill();
  ctx.restore();
  // Lit torch flame in the off hand.
  if (p.torchT > 0) {
    ctx.save();
    ctx.translate(-Math.cos(baseAng) * 12, -Math.sin(baseAng) * 12);
    ctx.strokeStyle = '#6b4a2b'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, 4); ctx.lineTo(0, -8); ctx.stroke();
    flame(ctx, 0, -8, 7, t, 3);
    ctx.restore();
  }
  ctx.restore();
}

// ---- the frame ---------------------------------------------------------------

export function drawWorld(ctx, s, t, screen) {
  const cam = camOf(s);
  const shx = s.shake > 0 ? (Math.random() - 0.5) * s.shake * 22 : 0;
  const shy = s.shake > 0 ? (Math.random() - 0.5) * s.shake * 22 : 0;
  ctx.save();
  ctx.translate(-cam.x + shx, -cam.y + shy);

  // Ground: a painter's green with darker meadow patches.
  const g = ctx.createLinearGradient(cam.x, cam.y, cam.x, cam.y + VIEW_H);
  g.addColorStop(0, '#5d8a44'); g.addColorStop(1, '#4c7838');
  ctx.fillStyle = g;
  ctx.fillRect(cam.x - 4, cam.y - 4, VIEW_W + 8, VIEW_H + 8);
  ctx.fillStyle = 'rgba(60,110,50,0.35)';
  for (const d of s.dressing) {
    if (d.x < cam.x - 30 || d.x > cam.x + VIEW_W + 30 || d.y < cam.y - 30 || d.y > cam.y + VIEW_H + 30) continue;
    if (d.kind === 'tuft') {
      ctx.strokeStyle = '#3e6b2e'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(d.x - 5, d.y); ctx.lineTo(d.x - 6, d.y - 8);
      ctx.moveTo(d.x, d.y); ctx.lineTo(d.x, d.y - 10);
      ctx.moveTo(d.x + 5, d.y); ctx.lineTo(d.x + 6, d.y - 8);
      ctx.stroke();
    } else if (d.kind === 'flower') {
      ctx.fillStyle = '#e8b23c';
      ctx.beginPath(); ctx.arc(d.x, d.y, 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f6ead2';
      for (let i = 0; i < 5; i += 1) {
        const a = i * Math.PI * 2 / 5 + d.seed;
        ctx.beginPath(); ctx.arc(d.x + Math.cos(a) * 5, d.y + Math.sin(a) * 5, 2.4, 0, Math.PI * 2); ctx.fill();
      }
    } else {
      ctx.fillStyle = 'rgba(120,120,110,0.5)';
      ctx.beginPath(); ctx.ellipse(d.x, d.y, 4, 3, d.seed, 0, Math.PI * 2); ctx.fill();
    }
  }

  // The pond.
  ctx.fillStyle = '#3f7fa8';
  ctx.beginPath(); ctx.ellipse(s.pond.x, s.pond.y, s.pond.rx, s.pond.ry, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.beginPath(); ctx.ellipse(s.pond.x - 40, s.pond.y - 30, s.pond.rx * 0.55, s.pond.ry * 0.4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(220,235,220,0.5)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(s.pond.x, s.pond.y, s.pond.rx, s.pond.ry, 0, 0, Math.PI * 2); ctx.stroke();

  // Nodes, sorted by depth so nearer trees overlap farther ones.
  const drawables = [];
  for (const n of s.nodes) drawables.push({ y: n.y, draw: () => {
    if (n.kind === 'pine') pineTree(ctx, n.x, n.y, 1, n.shake, n.seed);
    else if (n.kind === 'rock') rock(ctx, n.x, n.y, 1, n.shake, n.seed);
    else berryBush(ctx, n.x, n.y, 1, n.hp > 0, n.shake);
  } });
  for (const b of s.builds) drawables.push({ y: b.y, draw: () => {
    if (b.kind === 'fire') {
      ctx.fillStyle = '#8b9096';
      for (let i = 0; i < 7; i += 1) {
        const a = i / 7 * Math.PI * 2;
        ctx.beginPath(); ctx.arc(b.x + Math.cos(a) * 17, b.y + Math.sin(a) * 9, 4.5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#3a2a1c';
      ctx.beginPath(); ctx.ellipse(b.x, b.y + 2, 13, 7, 0, 0, Math.PI * 2); ctx.fill();
      if (b.fuel > 0) flame(ctx, b.x, b.y + 2, 13, t, b.x * 0.01);
      else {
        ctx.fillStyle = '#6b6b6b';
        ctx.beginPath(); ctx.arc(b.x - 3, b.y - 2, 2, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(b.x + 4, b.y - 1, 2, 0, Math.PI * 2); ctx.fill();
      }
    } else {
      ctx.save();
      ctx.translate(b.x, b.y); ctx.rotate(b.angle);
      ctx.fillStyle = '#8a6a42';
      for (let i = -1; i <= 1; i += 1) ctx.fillRect(-5, i * 13 - 6, 10, 26);
      ctx.fillStyle = '#6b4a2b';
      ctx.fillRect(-5, -20, 10, 4);
      ctx.restore();
      if (b.hp < 40) {
        ctx.fillStyle = 'rgba(0,0,0,0.4)';
        ctx.fillRect(b.x - 18, b.y - 30, 36, 4);
        ctx.fillStyle = '#e08a3c';
        ctx.fillRect(b.x - 18, b.y - 30, 36 * b.hp / 40, 4);
      }
    }
  } });
  for (const h of s.hounds) drawables.push({ y: h.y, draw: () => {
    const faceAng = Math.atan2(s.player.y - h.y, s.player.x - h.x);
    houndShape(ctx, h.x, h.y, faceAng, h.flash, h.seed, t);
  } });
  drawables.push({ y: s.player.y, draw: () => playerShape(ctx, s.player, t) });
  drawables.sort((a, b) => a.y - b.y);
  for (const d of drawables) d.draw();

  // Floating pickup texts.
  ctx.font = 'bold 15px Georgia, serif';
  ctx.textAlign = 'center';
  for (const f of s.floats) {
    ctx.globalAlpha = Math.min(1, f.t);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;

  // Particles.
  for (const pt of s.particles) {
    ctx.globalAlpha = Math.max(0, pt.t * 1.6);
    ctx.fillStyle = pt.color;
    ctx.beginPath(); ctx.arc(pt.x, pt.y, 3, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  drawLighting(ctx, s, t, cam);
  drawRain(ctx, s, t);
  drawFog(ctx, s);
}

function drawLighting(ctx, s, t, cam) {
  const dl = daylight(s.time);
  if (dl >= 0.99 && s.player.torchT <= 0) return; // full day: no darkness pass
  if (!lightCanvas) {
    lightCanvas = document.createElement('canvas');
    lightCanvas.width = VIEW_W; lightCanvas.height = VIEW_H;
  }
  const lc = lightCanvas.getContext('2d');
  lc.clearRect(0, 0, VIEW_W, VIEW_H);
  const dark = (1 - dl) * 0.62;
  lc.fillStyle = `rgba(8,10,34,${dark.toFixed(3)})`;
  lc.fillRect(0, 0, VIEW_W, VIEW_H);
  lc.globalCompositeOperation = 'destination-out';
  const hole = (x, y, r, strength) => {
    const gx = x - cam.x; const gy = y - cam.y;
    if (gx < -r || gx > VIEW_W + r || gy < -r || gy > VIEW_H + r) return;
    const gr = lc.createRadialGradient(gx, gy, r * 0.15, gx, gy, r);
    gr.addColorStop(0, `rgba(0,0,0,${strength})`);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    lc.fillStyle = gr;
    lc.beginPath(); lc.arc(gx, gy, r, 0, Math.PI * 2); lc.fill();
  };
  for (const b of s.builds) {
    if (b.kind === 'fire' && b.fuel > 0) {
      const flicker = 1 + Math.sin(t * 11 + b.x) * 0.06;
      hole(b.x, b.y, FIRE_LIGHT_RADIUS * flicker, 0.95);
    }
  }
  if (s.player.torchT > 0) hole(s.player.x, s.player.y, TORCH_LIGHT_RADIUS, 0.9);
  hole(s.player.x, s.player.y, 110, 0.55); // you can always see your own feet
  lc.globalCompositeOperation = 'source-over';
  ctx.drawImage(lightCanvas, 0, 0);
  // Warm glow over the lit fires, after the dark.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const b of s.builds) {
    if (b.kind !== 'fire' || b.fuel <= 0) continue;
    const gx = b.x - cam.x; const gy = b.y - cam.y;
    const flicker = 1 + Math.sin(t * 11 + b.x) * 0.08;
    const gr = ctx.createRadialGradient(gx, gy, 8, gx, gy, FIRE_LIGHT_RADIUS * 0.7 * flicker);
    gr.addColorStop(0, 'rgba(255,166,40,0.20)');
    gr.addColorStop(1, 'rgba(255,166,40,0)');
    ctx.fillStyle = gr;
    ctx.beginPath(); ctx.arc(gx, gy, FIRE_LIGHT_RADIUS * 0.7 * flicker, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawRain(ctx, s, t) {
  if (s.rain < 0.05) return;
  ctx.save();
  ctx.strokeStyle = `rgba(200,215,235,${(0.35 * s.rain).toFixed(2)})`;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = 0; i < 90; i += 1) {
    const x = ((i * 137.5 + t * 60) % (VIEW_W + 40)) - 20;
    const y = ((i * 89.3 + t * 520) % (VIEW_H + 40)) - 20;
    ctx.moveTo(x, y);
    ctx.lineTo(x - 4, y + 16);
  }
  ctx.stroke();
  ctx.restore();
}

function drawFog(ctx, s) {
  const fog = s.weather === 'fog' ? 0.16 : phaseOf(s.time) === PHASE.DAWN ? 0.08 : 0;
  if (fog <= 0) return;
  const g = ctx.createLinearGradient(0, VIEW_H * 0.55, 0, VIEW_H);
  g.addColorStop(0, 'rgba(220,228,235,0)');
  g.addColorStop(1, `rgba(220,228,235,${fog})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

// ---- HUD ---------------------------------------------------------------------

function bar(ctx, x, y, w, h, frac, color, label, icon) {
  ctx.fillStyle = 'rgba(10,14,10,0.55)';
  ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
  ctx.fillStyle = '#2a2f2a';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, Math.max(0, w * Math.min(1, frac)), h);
  ctx.fillStyle = '#f6ead2';
  ctx.font = 'bold 11px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x + 6, y + h - 4);
  if (icon) icon(x + w - 16, y + h / 2);
}

function drawHud(ctx, s, t) {
  const p = s.player;
  ctx.save();
  // Top-left: the three needs.
  bar(ctx, 18, 16, 210, 18, p.hp / 100, '#c94a4a', 'HEALTH', (x, y) => heart(ctx, x, y, 7, '#ffd9d9'));
  bar(ctx, 18, 40, 210, 18, p.hunger / 100, '#e08a3c', 'HUNGER', (x, y) => {
    ctx.fillStyle = '#ffd9d9'; ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d84a6a'; ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
  });
  bar(ctx, 18, 64, 210, 18, p.warmth / 100, '#5a8fd6', 'WARMTH', (x, y) => flame(ctx, x, y + 5, 6, t, 1));

  // Top-center: the day and its sun/moon dial.
  const phase = phaseOf(s.time);
  const phaseLabel = { day: 'DAY', dusk: 'DUSK', night: 'NIGHT', dawn: 'DAWN' }[phase];
  ctx.fillStyle = 'rgba(10,14,10,0.55)';
  ctx.fillRect(VIEW_W / 2 - 110, 12, 220, 46);
  ctx.fillStyle = '#f6ead2';
  ctx.font = 'bold 17px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(`DAY ${s.day} — ${phaseLabel}`, VIEW_W / 2, 32);
  // Dial: an arc the sun travels by day, the moon by night.
  ctx.strokeStyle = '#f6ead2'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(VIEW_W / 2, 52, 14, Math.PI, 0); ctx.stroke();
  const arcPos = phase === PHASE.NIGHT || phase === PHASE.DUSK
    ? (s.time - DUSK_FRACTION) / (NIGHT_FRACTION - DUSK_FRACTION)
    : s.time / DAY_FRACTION;
  const ang = Math.PI + Math.min(1, Math.max(0, arcPos)) * Math.PI;
  const ox = VIEW_W / 2 + Math.cos(ang) * 14;
  const oy = 52 - Math.sin(ang) * 14;
  ctx.fillStyle = phase === PHASE.NIGHT || phase === PHASE.DUSK ? '#dfe6ff' : '#ffd23c';
  ctx.beginPath(); ctx.arc(ox, oy, 5.5, 0, Math.PI * 2); ctx.fill();

  // Top-right: the run's score.
  ctx.textAlign = 'right';
  ctx.font = 'bold 13px Georgia, serif';
  ctx.fillStyle = '#f6ead2';
  ctx.fillText(`Score ${scoreOf(s)}`, VIEW_W - 18, 28);
  ctx.font = '12px Georgia, serif';
  ctx.fillText(`Gathered ${s.stats.gathered} · Built ${s.stats.crafted} · Hounds ${s.stats.slain}`, VIEW_W - 18, 48);

  // Bottom-center: the inventory hotbar.
  const slot = 52; const gap = 6;
  const totalW = ITEM_ORDER.length * slot + (ITEM_ORDER.length - 1) * gap;
  let x = VIEW_W / 2 - totalW / 2;
  const y = VIEW_H - 64;
  ctx.textAlign = 'center';
  for (const item of ITEM_ORDER) {
    const count = s.inv[item];
    ctx.fillStyle = 'rgba(10,14,10,0.6)';
    ctx.fillRect(x, y, slot, slot);
    ctx.strokeStyle = count > 0 ? ITEM_COLOR[item] : 'rgba(246,234,210,0.25)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, slot - 2, slot - 2);
    drawItemIcon(ctx, item, x + slot / 2, y + 22);
    ctx.fillStyle = count > 0 ? '#f6ead2' : 'rgba(246,234,210,0.45)';
    ctx.font = 'bold 14px Georgia, serif';
    ctx.fillText(String(count), x + slot / 2, y + 44);
    ctx.font = '9px Georgia, serif';
    ctx.fillStyle = 'rgba(246,234,210,0.7)';
    ctx.fillText(ITEM_LABEL[item], x + slot / 2, y + slot + 12);
    x += slot + gap;
  }

  // Bottom-left: crafting and the keys that matter.
  ctx.textAlign = 'left';
  ctx.font = '12px Georgia, serif';
  ctx.fillStyle = 'rgba(246,234,210,0.92)';
  const craftLines = [
    `1 Campfire (${COSTS.fire.wood} wood ${COSTS.fire.stone} stone)   2 Torch (${COSTS.torch.wood} wood ${COSTS.torch.fibre} fibre)   3 Palisade (${COSTS.palisade.wood} wood)`,
    'Click / Space chop & fight · E pick berries · Q eat · C cook at fire · F feed fire · T torch · M mute',
  ];
  ctx.fillStyle = 'rgba(10,14,10,0.45)';
  ctx.fillRect(14, VIEW_H - 96, 560, 36);
  ctx.fillStyle = 'rgba(246,234,210,0.92)';
  ctx.fillText(craftLines[0], 20, VIEW_H - 80);
  ctx.fillText(craftLines[1], 20, VIEW_H - 64);

  // The objective line, under the day dial.
  ctx.textAlign = 'center';
  ctx.font = 'italic 14px Georgia, serif';
  ctx.fillStyle = '#ffe9a8';
  ctx.fillText(objectiveOf(s), VIEW_W / 2, 78);

  // First-ten-seconds control hint, so a new player reads the loop at a
  // glance without consulting the README. Day 1 starts at time 0.08, so the
  // window is the first 10 seconds of play; staged shots all sit later.
  if (s.day === 1 && s.time < 0.08 + 10 / DAY_SECONDS && !s.over) {
    const hint = 'WASD to move · Click to gather · 1-3 to craft';
    ctx.font = 'bold 15px Georgia, serif';
    const w = ctx.measureText(hint).width + 28;
    ctx.fillStyle = 'rgba(10,14,10,0.6)';
    ctx.fillRect(VIEW_W / 2 - w / 2, VIEW_H - 130, w, 30);
    ctx.fillStyle = '#fff3cf';
    ctx.textAlign = 'center';
    ctx.fillText(hint, VIEW_W / 2, VIEW_H - 110);
  }

  // A message, when one is live.
  if (s.messageT > 0) {
    ctx.globalAlpha = Math.min(1, s.messageT);
    ctx.font = 'bold 16px Georgia, serif';
    ctx.fillStyle = '#fff3cf';
    ctx.fillText(s.message, VIEW_W / 2, 108);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

function objectiveOf(s) {
  const p = s.player;
  if (s.over) return '';
  if (s.day === 1 && s.stats.crafted === 0) return 'Gather wood and stone — raise a campfire before nightfall.';
  if (isNight(s.time)) {
    const fire = nearestLitFire(s, p.x, p.y);
    if (!fire || fire.d > 300) return 'Night: stay near firelight — the gloomhounds are hunting.';
    return 'Night: hold the firelight. Cook meat, feed the fire, watch the dark.';
  }
  if (p.hunger < 35) return 'You are hungry — eat berries (Q) or roast meat at the fire (C).';
  if (s.inv.wood < 5) return 'Chop pines for wood; gather fibre and stone while the sun is up.';
  return 'The vale is calm — stockpile, build palisades, and be ready for dark.';
}

function drawItemIcon(ctx, item, x, y) {
  ctx.save();
  ctx.translate(x, y);
  if (item === 'wood') {
    ctx.fillStyle = '#b07a3e'; ctx.fillRect(-9, -3, 18, 6);
    ctx.fillStyle = '#8a5f2e'; ctx.beginPath(); ctx.arc(9, 0, 3, 0, Math.PI * 2); ctx.fill();
  } else if (item === 'stone') {
    ctx.fillStyle = '#9aa0a8';
    ctx.beginPath(); ctx.moveTo(-9, 4); ctx.lineTo(-5, -7); ctx.lineTo(5, -7); ctx.lineTo(9, 4); ctx.closePath(); ctx.fill();
  } else if (item === 'fibre') {
    ctx.strokeStyle = '#c9b458'; ctx.lineWidth = 2;
    for (let i = -1; i <= 1; i += 1) {
      ctx.beginPath(); ctx.moveTo(i * 5 - 2, -8); ctx.quadraticCurveTo(i * 5 + 3, 0, i * 5 - 2, 8); ctx.stroke();
    }
  } else if (item === 'berry') {
    ctx.fillStyle = '#d84a6a';
    ctx.beginPath(); ctx.arc(-4, 2, 5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(5, -2, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3f9a45'; ctx.fillRect(3, -10, 2, 5);
  } else if (item === 'meat') {
    ctx.fillStyle = '#c96a5a';
    ctx.beginPath(); ctx.ellipse(0, 1, 9, 6, 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#f6ead2'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(8, -4); ctx.lineTo(12, -8); ctx.stroke();
  } else if (item === 'cooked') {
    ctx.fillStyle = '#e08a3c';
    ctx.beginPath(); ctx.ellipse(0, 1, 9, 6, 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd23c'; ctx.beginPath(); ctx.arc(0, -4, 3, 0, Math.PI * 2); ctx.fill();
  } else if (item === 'torch') {
    ctx.strokeStyle = '#6b4a2b'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(0, -2); ctx.stroke();
    flame(ctx, 0, -2, 7, 1.2, 2);
  }
  ctx.restore();
}

// ---- screens -----------------------------------------------------------------

function panel(ctx, title, lines, accent) {
  ctx.save();
  ctx.fillStyle = 'rgba(8,10,16,0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const w = 620; const h = 120 + lines.length * 30;
  const x = VIEW_W / 2 - w / 2; const y = VIEW_H / 2 - h / 2;
  ctx.fillStyle = '#1d2b1a';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = accent; ctx.lineWidth = 3;
  ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = '#f6ead2';
  ctx.textAlign = 'center';
  ctx.font = 'bold 34px Georgia, serif';
  ctx.fillText(title, VIEW_W / 2, y + 52);
  ctx.font = '16px Georgia, serif';
  lines.forEach((line, i) => ctx.fillText(line, VIEW_W / 2, y + 92 + i * 30));
  ctx.restore();
}

export function drawTitle(ctx, s) {
  panel(ctx, 'EMBERFALL VALE', [
    'You are Wren, keeper of the last ember, alone in a hungry vale.',
    'Gather by day. Build a fire. Survive the gloomhounds of the night.',
    'WASD move · Mouse aim · Click / Space chop & fight · E pick · Q eat',
    '1 campfire · 2 torch · 3 palisade · C cook · F feed the fire · T light torch',
    'Survive to the dawn of Day 6 and the vale is yours.',
    '',
    'Click or press Enter to begin',
  ], '#f2b13c');
}

export function drawGameOver(ctx, s) {
  panel(ctx, 'THE VALE CLAIMS YOU', [
    s.overCause,
    `You survived ${s.day - 1} day${s.day - 1 === 1 ? '' : 's'} · gathered ${s.stats.gathered} · built ${s.stats.crafted} · felled ${s.stats.slain} hounds`,
    `Score ${scoreOf(s)}`,
    '',
    'Press R to try again',
  ], '#c94a4a');
}

export function drawVictory(ctx, s) {
  panel(ctx, 'THE VALE ENDURES', [
    `Dawn of Day ${WIN_DAY} — you kept the ember alive through ${WIN_DAY - 1} nights.`,
    `Gathered ${s.stats.gathered} · built ${s.stats.crafted} · felled ${s.stats.slain} hounds · score ${scoreOf(s)}`,
    '',
    'Press Enter to keep playing, or R to begin a new vale',
  ], '#7fd6a0');
}

export function drawPaused(ctx) {
  ctx.save();
  ctx.fillStyle = 'rgba(8,10,16,0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.fillStyle = '#f6ead2';
  ctx.textAlign = 'center';
  ctx.font = 'bold 30px Georgia, serif';
  ctx.fillText('Paused — press P to return to the vale', VIEW_W / 2, VIEW_H / 2);
  ctx.restore();
}

export { drawHud, DAY_SECONDS };
