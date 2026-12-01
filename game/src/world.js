// Emberfall Vale — the world and its rules. One state object holds the player, the
// vale, the day/night clock, the weather and the gloomhounds; step() advances it by
// dt seconds from one plain input object, so the live game and the screenshot
// autopilot play by exactly the same rules.
import {
  WORLD_W, WORLD_H, DAY_SECONDS, DAY_FRACTION, DUSK_FRACTION, NIGHT_FRACTION,
  WIN_DAY, PLAYER_SPEED, PLAYER_RADIUS, HATCHET_RANGE, HATCHET_ARC, HATCHET_DAMAGE,
  HATCHET_COOLDOWN, HOUND_SPEED, HOUND_HP, HOUND_DAMAGE, HOUND_BITE_COOLDOWN,
  HOUND_SPAWN_INTERVAL, FIRE_KEEP_OUT, COSTS, FIRE_FUEL_SECONDS, TORCH_SECONDS,
  HUNGER_DRAIN_DAY, HUNGER_DRAIN_NIGHT, WARMTH_DRAIN_NIGHT, WARMTH_RESTORE_DAY,
  HEALTH_DRAIN_STARVING, HEALTH_DRAIN_FREEZING, HEALTH_REGEN, FOOD, NODE,
} from './config.js';
import { makeRng } from './random.js';
import { sfx } from './audio.js';

export const PHASE = { DAY: 'day', DUSK: 'dusk', NIGHT: 'night', DAWN: 'dawn' };

export function phaseOf(time) {
  if (time < DAY_FRACTION) return PHASE.DAY;
  if (time < DUSK_FRACTION) return PHASE.DUSK;
  if (time < NIGHT_FRACTION) return PHASE.NIGHT;
  return PHASE.DAWN;
}

// 1 at noon, 0 at midnight — the renderer's daylight knob.
export function daylight(time) {
  const phase = phaseOf(time);
  if (phase === PHASE.DAY) return 1;
  if (phase === PHASE.DUSK) return 1 - (time - DAY_FRACTION) / (DUSK_FRACTION - DAY_FRACTION) * 0.75;
  if (phase === PHASE.NIGHT) return 0.25;
  return 0.25 + (time - NIGHT_FRACTION) / (1 - NIGHT_FRACTION) * 0.75;
}

export function isNight(time) { return phaseOf(time) === PHASE.NIGHT; }

function emptyInv() { return { wood: 0, stone: 0, fibre: 0, berry: 0, meat: 0, cooked: 0, torch: 0 }; }

export function createWorld(seed) {
  const world = {
    seed,
    state: null,
    reset() { this.state = generate(seed); },
  };
  world.reset();
  return world;
}

function generate(seed) {
  const rng = makeRng(seed);
  const s = {
    rng,
    time: 0.08, // morning, just after dawn
    day: 1,
    weather: 'clear',
    rain: 0, // 0..1 rain strength, eased toward its target
    rainTarget: 0,
    player: {
      x: WORLD_W / 2, y: WORLD_H / 2,
      hp: 100, hunger: 100, warmth: 100,
      faceX: 1, faceY: 0, swingT: 0, swingA: 0, hurtT: 0, torchT: 0,
      moving: false,
    },
    inv: emptyInv(),
    nodes: [],
    builds: [],
    hounds: [],
    particles: [],
    floats: [],
    spawnT: 8,
    message: 'Day 1 — gather wood and stone, and build a campfire before dark.',
    messageT: 7,
    over: false, overCause: '',
    won: false, wonShown: false,
    stats: { gathered: 0, crafted: 0, slain: 0, cooked: 0 },
    shake: 0,
  };

  // The pond: shallow water that slows anything wading through it.
  s.pond = { x: 1980, y: 1290, rx: 280, ry: 165 };

  // Scatter the vale. Nodes keep clear of the spawn clearing and of the pond.
  const clearOf = (x, y, r) => {
    const dx = x - s.player.x; const dy = y - s.player.y;
    if (dx * dx + dy * dy < (r + 150) * (r + 150)) return false;
    const px = (x - s.pond.x) / (s.pond.rx + r); const py = (y - s.pond.y) / (s.pond.ry + r);
    return px * px + py * py > 1;
  };
  const place = (kind, count, radius) => {
    let placed = 0; let guard = 0;
    while (placed < count && guard < 4000) {
      guard += 1;
      const x = rng.range(90, WORLD_W - 90);
      const y = rng.range(90, WORLD_H - 90);
      if (!clearOf(x, y, radius)) continue;
      let ok = true;
      for (const n of s.nodes) {
        const dx = n.x - x; const dy = n.y - y;
        if (dx * dx + dy * dy < (radius + n.r + 26) * (radius + n.r + 26)) { ok = false; break; }
      }
      if (!ok) continue;
      s.nodes.push({ kind, x, y, r: radius, hp: NODE[kind].hp, maxHp: NODE[kind].hp, shake: 0, seed: rng.next() });
      placed += 1;
    }
  };
  place('pine', 58, 26);
  place('rock', 32, 24);
  place('bush', 28, 20);

  // Ground dressing: grass tufts, emberflowers, pebbles — drawn, never collided with.
  s.dressing = [];
  for (let i = 0; i < 520; i += 1) {
    s.dressing.push({
      x: rng.range(20, WORLD_W - 20), y: rng.range(20, WORLD_H - 20),
      kind: rng.pick(['tuft', 'tuft', 'tuft', 'flower', 'pebble']),
      seed: rng.next(),
    });
  }
  return s;
}

// ---- helpers ---------------------------------------------------------------

function dist(ax, ay, bx, by) { return Math.hypot(ax - bx, ay - by); }

function inPond(s, x, y) {
  const px = (x - s.pond.x) / s.pond.rx; const py = (y - s.pond.y) / s.pond.ry;
  return px * px + py * py < 1;
}

export function nearestLitFire(s, x, y) {
  let best = null; let bestD = Infinity;
  for (const b of s.builds) {
    if (b.kind !== 'fire' || b.fuel <= 0) continue;
    const d = dist(x, y, b.x, b.y);
    if (d < bestD) { bestD = d; best = b; }
  }
  return best ? { build: best, d: bestD } : null;
}

function addFloat(s, x, y, text, color) {
  s.floats.push({ x, y, text, color, t: 1.1 });
}

function burst(s, x, y, color, n, speed) {
  for (let i = 0; i < n; i += 1) {
    const a = s.rng.range(0, Math.PI * 2);
    const v = s.rng.range(speed * 0.3, speed);
    s.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: s.rng.range(0.3, 0.7), color });
  }
}

function say(s, text, seconds = 5) { s.message = text; s.messageT = seconds; }

function canAfford(inv, cost) {
  for (const k of Object.keys(cost)) if ((inv[k] || 0) < cost[k]) return false;
  return true;
}
function pay(inv, cost) { for (const k of Object.keys(cost)) inv[k] -= cost[k]; }

// ---- harvesting, crafting, combat ------------------------------------------

function swingHits(s, px, py, ax, ay) {
  // Everything the hatchet's arc touches: nodes first, then hounds.
  const range = HATCHET_RANGE + 26;
  for (const n of s.nodes) {
    if (n.hp <= 0) continue;
    const d = dist(px, py, n.x, n.y);
    if (d > range) continue;
    const ang = Math.atan2(n.y - py, n.x - px);
    let diff = Math.abs(ang - Math.atan2(ay - py, ax - px));
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    if (diff < HATCHET_ARC) hitNode(s, n);
  }
  for (const h of s.hounds) {
    const d = dist(px, py, h.x, h.y);
    if (d > HATCHET_RANGE + 18) continue;
    const ang = Math.atan2(h.y - py, h.x - px);
    let diff = Math.abs(ang - Math.atan2(ay - py, ax - px));
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    if (diff < HATCHET_ARC) hitHound(s, h);
  }
}

function hitNode(s, n) {
  n.hp -= 1; n.shake = 0.25;
  sfx.chop();
  burst(s, n.x, n.y - 10, n.kind === 'pine' ? '#7fae5a' : n.kind === 'rock' ? '#9aa0a8' : '#d84a6a', 6, 70);
  if (n.hp > 0) return;
  const yields = NODE[n.kind].yields;
  for (const k of Object.keys(yields)) {
    s.inv[k] += yields[k];
    s.stats.gathered += yields[k];
    addFloat(s, n.x, n.y - 30, `+${yields[k]} ${k}`, '#ffe9a8');
  }
  sfx.pickup();
  if (n.kind === 'bush') { n.picked = true; } // regrows at dawn
  else s.nodes.splice(s.nodes.indexOf(n), 1);
}

function hitHound(s, h) {
  h.hp -= HATCHET_DAMAGE;
  h.flash = 0.15;
  h.kx = (h.x - s.player.x) / Math.max(1, dist(h.x, h.y, s.player.x, s.player.y)) * 160;
  h.ky = (h.y - s.player.y) / Math.max(1, dist(h.x, h.y, s.player.x, s.player.y)) * 160;
  sfx.hit();
  burst(s, h.x, h.y, '#8a7fd6', 8, 90);
  if (h.hp > 0) return;
  s.hounds.splice(s.hounds.indexOf(h), 1);
  s.stats.slain += 1;
  s.inv.meat += 1;
  addFloat(s, h.x, h.y - 20, '+1 Raw Meat', '#ffb08a');
  burst(s, h.x, h.y, '#5a4a8a', 16, 120);
  sfx.houndDie();
  say(s, 'Gloomhound down — its meat will keep you fed.', 3);
}

function tryCraft(s, kind) {
  const p = s.player;
  const cost = COSTS[kind];
  if (!cost) return;
  if (!canAfford(s.inv, cost)) {
    say(s, `Not enough for that — need ${Object.entries(cost).map(([k, v]) => `${v} ${k}`).join(' + ')}.`, 3);
    sfx.denied();
    return;
  }
  if (kind === 'torch') {
    pay(s.inv, cost);
    s.inv.torch += 1;
    s.stats.crafted += 1;
    addFloat(s, p.x, p.y - 30, '+1 Torch (press T to light)', '#f2b13c');
    sfx.craft();
    return;
  }
  const fx = p.x + p.faceX * 52; const fy = p.y + p.faceY * 52;
  if (fx < 60 || fx > WORLD_W - 60 || fy < 60 || fy > WORLD_H - 60) { say(s, 'No room to build there.', 2); return; }
  for (const b of s.builds) if (dist(fx, fy, b.x, b.y) < 70) { say(s, 'Too close to something already built.', 2); return; }
  pay(s.inv, cost);
  if (kind === 'fire') s.builds.push({ kind: 'fire', x: fx, y: fy, fuel: FIRE_FUEL_SECONDS });
  else s.builds.push({ kind: 'palisade', x: fx, y: fy, hp: 40, angle: Math.atan2(p.faceY, p.faceX) });
  s.stats.crafted += 1;
  burst(s, fx, fy, '#f2b13c', 14, 90);
  sfx.craft();
  say(s, kind === 'fire' ? 'Campfire lit — its glow keeps the hounds at bay.' : 'Palisade raised — the hounds will have to chew through it.', 4);
}

function tryEat(s) {
  const p = s.player;
  if (s.inv.cooked > 0) {
    s.inv.cooked -= 1;
    p.hunger = Math.min(100, p.hunger + FOOD.cooked.hunger);
    p.hp = Math.min(100, p.hp + FOOD.cooked.health);
    addFloat(s, p.x, p.y - 30, 'Ate roast (+38 hunger)', '#ffe9a8');
  } else if (s.inv.berry > 0) {
    s.inv.berry -= 1;
    p.hunger = Math.min(100, p.hunger + FOOD.berry.hunger);
    addFloat(s, p.x, p.y - 30, 'Ate berries (+14 hunger)', '#ff9db4');
  } else if (s.inv.meat > 0) {
    s.inv.meat -= 1;
    p.hunger = Math.min(100, p.hunger + FOOD.meat.hunger);
    p.hp = Math.max(1, p.hp + FOOD.meat.health);
    addFloat(s, p.x, p.y - 30, 'Ate raw meat… risky', '#ffb08a');
  } else { say(s, 'Nothing to eat — gather berries or hunt a hound.', 3); sfx.denied(); return; }
  sfx.eat();
}

function tryCook(s) {
  const p = s.player;
  const fire = nearestLitFire(s, p.x, p.y);
  if (!fire || fire.d > 130) { say(s, 'Stand by a lit campfire to cook.', 3); sfx.denied(); return; }
  if (s.inv.meat <= 0) { say(s, 'No raw meat to cook — hunt a gloomhound at night.', 3); sfx.denied(); return; }
  s.inv.meat -= 1; s.inv.cooked += 1; s.stats.cooked += 1;
  addFloat(s, p.x, p.y - 30, 'Cooked +1 Roast', '#e08a3c');
  sfx.cook();
}

function tryFuel(s) {
  const p = s.player;
  let best = null; let bestD = Infinity;
  for (const b of s.builds) {
    if (b.kind !== 'fire') continue;
    const d = dist(p.x, p.y, b.x, b.y);
    if (d < bestD) { bestD = d; best = b; }
  }
  if (!best || bestD > 110) { say(s, 'Stand by your campfire to feed it wood.', 3); sfx.denied(); return; }
  if (s.inv.wood <= 0) { say(s, 'No wood to feed the fire.', 3); sfx.denied(); return; }
  s.inv.wood -= 1;
  best.fuel += FIRE_FUEL_SECONDS;
  addFloat(s, best.x, best.y - 34, `Fire +${FIRE_FUEL_SECONDS}s`, '#f2b13c');
  sfx.craft();
}

function tryTorch(s) {
  const p = s.player;
  if (p.torchT > 0) { p.torchT = 0; say(s, 'Torch doused.', 2); return; }
  if (s.inv.torch <= 0) { say(s, 'No torch — craft one (key 2) from wood and fibre.', 3); sfx.denied(); return; }
  s.inv.torch -= 1;
  p.torchT = TORCH_SECONDS;
  sfx.craft();
  say(s, 'Torch lit — its small light pushes the dark back.', 3);
}

function tryInteract(s) {
  // E picks berries from the nearest bush without swinging.
  const p = s.player;
  let best = null; let bestD = Infinity;
  for (const n of s.nodes) {
    if (n.kind !== 'bush' || n.hp <= 0) continue;
    const d = dist(p.x, p.y, n.x, n.y);
    if (d < bestD) { bestD = d; best = n; }
  }
  if (best && bestD < 78) hitNode(s, best);
}

// ---- hounds ----------------------------------------------------------------

function spawnHound(s) {
  const p = s.player;
  const a = s.rng.range(0, Math.PI * 2);
  const d = s.rng.range(420, 560);
  const x = Math.max(60, Math.min(WORLD_W - 60, p.x + Math.cos(a) * d));
  const y = Math.max(60, Math.min(WORLD_H - 60, p.y + Math.sin(a) * d));
  s.hounds.push({ x, y, hp: HOUND_HP, attackT: 0, flash: 0, kx: 0, ky: 0, seed: s.rng.next(), growled: false });
  sfx.growl();
}

function stepHounds(s, dt) {
  const p = s.player;
  for (const h of [...s.hounds]) {
    h.flash = Math.max(0, h.flash - dt);
    h.attackT = Math.max(0, h.attackT - dt);
    // Knockback decay.
    h.x += h.kx * dt; h.y += h.ky * dt;
    h.kx *= 0.86; h.ky *= 0.86;
    const d = dist(h.x, h.y, p.x, p.y);
    const fire = nearestLitFire(s, h.x, h.y);
    if (fire && fire.d < FIRE_KEEP_OUT && d > 90) {
      // A lit fire holds them off: circle it at the edge of the glow.
      const ang = Math.atan2(h.y - fire.build.y, h.x - fire.build.x);
      const tx = fire.build.x + Math.cos(ang + 0.6) * (FIRE_KEEP_OUT + 10);
      const ty = fire.build.y + Math.sin(ang + 0.6) * (FIRE_KEEP_OUT + 10);
      const td = dist(h.x, h.y, tx, ty);
      if (td > 4) { h.x += (tx - h.x) / td * HOUND_SPEED * 0.7 * dt; h.y += (ty - h.y) / td * HOUND_SPEED * 0.7 * dt; }
      continue;
    }
    // Chew through a palisade that stands between hound and player.
    let blocked = null;
    for (const b of s.builds) {
      if (b.kind !== 'palisade') continue;
      if (dist(h.x, h.y, b.x, b.y) < 44 && dist(p.x, p.y, b.x, b.y) < 200) { blocked = b; break; }
    }
    if (blocked && h.attackT <= 0) {
      blocked.hp -= 5;
      h.attackT = HOUND_BITE_COOLDOWN;
      sfx.hit();
      burst(s, blocked.x, blocked.y, '#b07a3e', 5, 60);
      if (blocked.hp <= 0) {
        s.builds.splice(s.builds.indexOf(blocked), 1);
        say(s, 'A palisade has fallen!', 3);
      }
      continue;
    }
    if (d > 34) {
      const sp = HOUND_SPEED * (s.rain > 0.4 ? 0.9 : 1);
      h.x += (p.x - h.x) / d * sp * dt;
      h.y += (p.y - h.y) / d * sp * dt;
    } else if (h.attackT <= 0 && p.hurtT <= 0) {
      p.hp -= HOUND_DAMAGE;
      p.hurtT = 0.7;
      h.attackT = HOUND_BITE_COOLDOWN;
      s.shake = 0.3;
      sfx.hurt();
      burst(s, p.x, p.y, '#d84a4a', 10, 110);
      if (p.hp <= 0) { p.hp = 0; s.over = true; s.overCause = 'Torn down by gloomhounds in the dark.'; }
    }
  }
}

// ---- the step ---------------------------------------------------------------

export function stepWorld(world, dt, input) {
  const s = world.state;
  if (s.over) return;
  const p = s.player;

  // --- clock ---
  const prevTime = s.time;
  s.time += dt / DAY_SECONDS;
  if (s.time >= 1) {
    s.time -= 1;
    s.day += 1;
    // A new dawn: bushes fruit again, the hounds melt away, weather re-rolls.
    for (const n of s.nodes) if (n.kind === 'bush') { n.hp = 1; n.picked = false; }
    s.hounds = [];
    s.weather = s.rng.chance(0.32) ? 'rain' : (s.rng.chance(0.3) ? 'fog' : 'clear');
    s.rainTarget = s.weather === 'rain' ? 1 : 0;
    if (s.day >= WIN_DAY && !s.won) {
      s.won = true;
      say(s, `Dawn of day ${WIN_DAY} — you endured. The vale is yours.`, 8);
      sfx.dawn();
    } else {
      say(s, `Day ${s.day} dawns — the bushes have fruited again.`, 5);
      sfx.dawn();
    }
  }
  if (prevTime < DUSK_FRACTION && s.time >= DUSK_FRACTION) {
    say(s, 'Dusk — the gloomhounds will stir soon. Get to your fire.', 6);
    sfx.night();
  }
  s.rain += (s.rainTarget - s.rain) * Math.min(1, dt * 0.4);

  // --- movement ---
  let mx = input.mx || 0; let my = input.my || 0;
  const len = Math.hypot(mx, my);
  if (len > 1) { mx /= len; my /= len; }
  p.moving = len > 0.1;
  let speed = PLAYER_SPEED;
  if (inPond(s, p.x, p.y)) speed *= 0.65;
  p.x = Math.max(24, Math.min(WORLD_W - 24, p.x + mx * speed * dt));
  p.y = Math.max(24, Math.min(WORLD_H - 24, p.y + my * speed * dt));
  // Push out of nodes, fires and palisades.
  const solids = [...s.nodes, ...s.builds];
  for (const o of solids) {
    const r = o.r || (o.kind === 'fire' ? 20 : 24);
    const d = dist(p.x, p.y, o.x, o.y);
    const min = r + PLAYER_RADIUS;
    if (d > 0.01 && d < min) {
      p.x = o.x + (p.x - o.x) / d * min;
      p.y = o.y + (p.y - o.y) / d * min;
    }
  }
  // Face the mouse (world coords) when it moves; else face the walk direction.
  const aimDx = (input.aimX ?? p.x) - p.x;
  const aimDy = (input.aimY ?? p.y) - p.y;
  if (Math.hypot(aimDx, aimDy) > 12) {
    p.faceX = aimDx / Math.hypot(aimDx, aimDy);
    p.faceY = aimDy / Math.hypot(aimDx, aimDy);
  } else if (p.moving) { p.faceX = mx; p.faceY = my; }

  // --- actions ---
  p.swingT = Math.max(0, p.swingT - dt);
  p.hurtT = Math.max(0, p.hurtT - dt);
  p.torchT = Math.max(0, p.torchT - dt);
  if (input.swing && p.swingT <= 0) {
    p.swingT = HATCHET_COOLDOWN;
    p.swingA = Math.atan2(aimDy, aimDx);
    sfx.swing();
    swingHits(s, p.x, p.y, input.aimX ?? p.x + p.faceX * 60, input.aimY ?? p.y + p.faceY * 60);
  }
  if (input.interact) tryInteract(s);
  if (input.craft) tryCraft(s, input.craft);
  if (input.eat) tryEat(s);
  if (input.cook) tryCook(s);
  if (input.fuel) tryFuel(s);
  if (input.torch) tryTorch(s);

  // --- fire fuel ---
  for (const b of s.builds) {
    if (b.kind !== 'fire') continue;
    if (b.fuel > 0) b.fuel -= dt * (s.rain > 0.4 ? 1.8 : 1);
    if (b.fuel < 0) b.fuel = 0;
  }

  // --- needs ---
  const night = isNight(s.time);
  p.hunger -= dt * (night ? HUNGER_DRAIN_NIGHT : HUNGER_DRAIN_DAY);
  const fire = nearestLitFire(s, p.x, p.y);
  const nearFire = fire && fire.d < 300;
  if (night && !nearFire && p.torchT <= 0) p.warmth -= dt * WARMTH_DRAIN_NIGHT;
  else if (night && !nearFire) p.warmth -= dt * WARMTH_DRAIN_NIGHT * 0.45;
  else if (!night) p.warmth = Math.min(100, p.warmth + dt * WARMTH_RESTORE_DAY);
  if (nearFire) p.warmth = Math.min(100, p.warmth + dt * 6);
  if (p.hunger <= 0) { p.hunger = 0; p.hp -= dt * HEALTH_DRAIN_STARVING; }
  if (p.warmth <= 0) { p.warmth = 0; p.hp -= dt * HEALTH_DRAIN_FREEZING; }
  if (p.hp <= 0) {
    p.hp = 0;
    s.over = true;
    s.overCause = p.hunger <= 0 ? 'Hunger took you in the end.' : p.warmth <= 0 ? 'The cold of the vale took you.' : 'Torn down by gloomhounds in the dark.';
  }
  if (p.hp > 0 && p.hunger > 60 && p.warmth > 40) p.hp = Math.min(100, p.hp + dt * HEALTH_REGEN);

  // --- hounds ---
  if (night) {
    s.spawnT -= dt;
    const cap = Math.min(2 + s.day, 7);
    if (s.spawnT <= 0 && s.hounds.length < cap) {
      s.spawnT = HOUND_SPAWN_INTERVAL;
      spawnHound(s);
      if (s.hounds.length === 1) say(s, 'A gloomhound howls — they hunt at night!', 4);
    }
  }
  stepHounds(s, dt);

  // --- particles, floats, messages ---
  for (const pt of [...s.particles]) { pt.t -= dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt; if (pt.t <= 0) s.particles.splice(s.particles.indexOf(pt), 1); }
  for (const f of [...s.floats]) { f.t -= dt; f.y -= 26 * dt; if (f.t <= 0) s.floats.splice(s.floats.indexOf(f), 1); }
  for (const n of s.nodes) n.shake = Math.max(0, n.shake - dt);
  if (s.messageT > 0) s.messageT -= dt;
  s.shake = Math.max(0, s.shake - dt * 2);
}

export function scoreOf(s) {
  return (s.day - 1) * 100 + s.stats.slain * 15 + s.stats.crafted * 10 + s.stats.gathered * 2;
}
