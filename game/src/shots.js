// Emberfall Vale — the screenshot scenes behind ?shot=cover|gather|night|storm.
// Each scene plays the real rules forward from a fresh world for a fixed stretch,
// steered by a simple autopilot (walk to the nearest thing the run still needs,
// chop it, build the fire, stand in its light when the hounds come), so every
// frame is what a short game really looks like — and the same seed always stages
// the same frame.
import { stepWorld, isNight } from './world.js';
import { DAY_SECONDS } from './config.js';

const STEP = 1 / 30;

function baseInput(s) {
  const p = s.player;
  return {
    mx: 0, my: 0,
    aimX: p.x + p.faceX * 60, aimY: p.y + p.faceY * 60,
    swing: false, interact: false, eat: false, cook: false,
    fuel: false, torch: false, craft: null,
    start: false, restart: false, pause: false, mute: false,
  };
}

function nearestNode(s, kinds) {
  const p = s.player;
  let best = null; let bestD = Infinity;
  for (const n of s.nodes) {
    if (n.hp <= 0 || !kinds.includes(n.kind)) continue;
    const d = Math.hypot(n.x - p.x, n.y - p.y);
    if (d < bestD) { bestD = d; best = n; }
  }
  return best ? { node: best, d: bestD } : null;
}

function moveToward(input, p, tx, ty, stopAt) {
  const dx = tx - p.x; const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  if (d > stopAt) { input.mx = dx / d; input.my = dy / d; }
  input.aimX = tx; input.aimY = ty;
  return d;
}

// The autopilot's one decision per tick: what does this run still need?
function pilot(s, wantPalisade, wantTorch, pacifist) {
  const p = s.player;
  const input = baseInput(s);
  const inv = s.inv;
  const fire = s.builds.find((b) => b.kind === 'fire');
  const palisade = s.builds.find((b) => b.kind === 'palisade');

  // Keep yourself fed and the fire fed.
  if (p.hunger < 55 && (inv.berry > 0 || inv.cooked > 0)) input.eat = true;
  if (fire && fire.fuel < 25 && inv.wood > 0) {
    if (Math.hypot(fire.x - p.x, fire.y - p.y) < 110) input.fuel = true;
  }
  if (wantTorch && p.torchT <= 0 && inv.torch === 0 && inv.wood >= 1 && inv.fibre >= 1) input.craft = 'torch';
  else if (wantTorch && p.torchT <= 0 && inv.torch > 0) input.torch = true;

  // Dusk: come home to the fire before the hounds stir — the run's whole
  // rhythm is gather by day, hold the firelight by night.
  if (s.time >= 0.6 && fire && !isNight(s.time)) {
    const fd = Math.hypot(fire.x - p.x, fire.y - p.y);
    if (fd > 60) { moveToward(input, p, fire.x + 50, fire.y + 30, 40); return input; }
  }

  // Night: hold the firelight and swing at anything that closes in.
  if (isNight(s.time) && s.hounds.length > 0) {
    let prey = null; let bestD = Infinity;
    for (const h of s.hounds) {
      const d = Math.hypot(h.x - p.x, h.y - p.y);
      if (d < bestD) { bestD = d; prey = h; }
    }
    if (fire) {
      const fd = Math.hypot(fire.x - p.x, fire.y - p.y);
      // Hug the fire: hounds circle its glow at ~150px, so standing within
      // 45px of the flame keeps their teeth out of reach.
      if (fd > 45) { moveToward(input, p, fire.x, fire.y, 30); return input; }
    }
    if (prey && bestD < 90 && !pacifist) { input.aimX = prey.x; input.aimY = prey.y; input.swing = true; }
    return input;
  }

  // Build the fire as soon as the vale gives you the parts.
  if (!fire && inv.wood >= 5 && inv.stone >= 3) { input.craft = 'fire'; return input; }
  // A palisade belongs beside the fire it guards: walk back to the fire first.
  if (wantPalisade && fire && !palisade && inv.wood >= 4) {
    const fd = Math.hypot(fire.x - p.x, fire.y - p.y);
    if (fd > 110) { moveToward(input, p, fire.x, fire.y, 80); return input; }
    input.craft = 'palisade'; return input;
  }

  // Gather in the order the run needs it.
  let target = null;
  if (inv.wood < 10) target = nearestNode(s, ['pine']);
  if (!target && inv.stone < 6) target = nearestNode(s, ['rock']);
  if (!target && inv.berry < 6) target = nearestNode(s, ['bush']);
  if (!target && inv.wood < 16) target = nearestNode(s, ['pine']);
  if (!target && fire) {
    // Stocked: wait by the fire, facing out into the vale.
    const d = moveToward(input, p, fire.x + 70, fire.y + 40, 30);
    if (d <= 60) { input.aimX = p.x + 200; input.aimY = p.y - 100; }
    return input;
  }
  if (!target) return input;

  const d = moveToward(input, p, target.node.x, target.node.y, 48);
  if (d < 62) {
    input.aimX = target.node.x; input.aimY = target.node.y;
    if (target.node.kind === 'bush') input.interact = true;
    else input.swing = true;
  }
  return input;
}

function runFor(world, seconds, wantPalisade, wantTorch, until, pacifist) {
  const s = world.state;
  const steps = Math.ceil(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (until && until(s)) break;
    stepWorld(world, STEP, pilot(s, wantPalisade, wantTorch, pacifist));
    if (s.over) break;
  }
}

/**
 * Set `world` to the named scene and return the screen to draw over it.
 * cover — late afternoon, fire lit, pack full, the vale at its warmest.
 * gather — morning, mid-swing on a pine, berries close by.
 * night — deep night, torch lit, fire lit, gloomhounds closing in.
 * storm — a rainy dusk, palisade up, the player feeding the fire.
 */
export function stageShot(name, world) {
  world.reset();
  const s = world.state;
  if (name === 'gather') {
    runFor(world, 14, false, false);
    // Walk to the nearest pine and stop beside it, hatchet raised — the frame
    // must catch the gathering itself, not the walk between nodes.
    for (let i = 0; i < 30 * 30; i += 1) {
      const near = nearestNode(s, ['pine']);
      if (!near) break;
      if (near.d < 58) break;
      const input = baseInput(s);
      moveToward(input, s.player, near.node.x, near.node.y, 48);
      stepWorld(world, STEP, input);
      if (s.over) break;
    }
    const near = nearestNode(s, ['pine']);
    if (near && near.d < 80) {
      stepWorld(world, STEP, { ...baseInput(s), aimX: near.node.x, aimY: near.node.y, swing: true });
    }
  } else if (name === 'night') {
    // Play into the night without fighting back, so the hounds that close
    // in stay on screen; then hold still by the fire for the frame.
    runFor(world, 130, false, true, (st) => st.time >= 0.82 && st.hounds.length >= 1, true);
    const s2 = world.state;
    for (let i = 0; i < 9 * 30; i += 1) {
      stepWorld(world, STEP, {
        mx: 0, my: 0, aimX: s2.player.x + 120, aimY: s2.player.y - 60,
        swing: false, interact: false, eat: false, cook: false,
        fuel: false, torch: false, craft: null,
        start: false, restart: false, pause: false, mute: false,
      });
      if (s2.over) break;
    }
  } else if (name === 'storm') {
    s.weather = 'rain'; s.rainTarget = 1; s.rain = 1;
    runFor(world, 80, true, false, (st) => st.time >= 0.66);
    // Come home to the fire so the frame holds fire, palisade and player together.
    const fire = s.builds.find((b) => b.kind === 'fire');
    if (fire) {
      for (let i = 0; i < 20 * 30; i += 1) {
        const d = Math.hypot(fire.x - s.player.x, fire.y - s.player.y);
        if (d < 80) break;
        const input = baseInput(s);
        moveToward(input, s.player, fire.x + 60, fire.y + 30, 40);
        stepWorld(world, STEP, input);
        if (s.over) break;
      }
      for (let i = 0; i < 2 * 30; i += 1) {
        stepWorld(world, STEP, { ...baseInput(s), aimX: fire.x + 220, aimY: fire.y - 90 });
        if (s.over) break;
      }
    }
  } else {
    // cover (and any unknown name): a full, warm afternoon.
    runFor(world, 56, false, false);
  }
  return { screen: 'play' };
}
