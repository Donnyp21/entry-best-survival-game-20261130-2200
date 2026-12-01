// Emberfall Vale — the game loop. Wires the world, the renderer, the input and the
// sounds together; a ?shot= parameter stages a screenshot scene instead of the
// title screen, and window.__emberfall exposes the live state for play-testing.
import { createWorld, stepWorld } from './world.js';
import {
  drawWorld, drawHud, drawTitle, drawGameOver, drawVictory, drawPaused, cameraOf,
} from './render.js';
import { createInput } from './input.js';
import { ensureAudio, toggleMute, sfx } from './audio.js';
import { stageShot } from './shots.js';
import { VIEW_W, VIEW_H } from './config.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = VIEW_W;
canvas.height = VIEW_H;

const params = new URLSearchParams(location.search);
const seed = parseInt(params.get('seed') || '1', 10) || 1;
const world = createWorld(seed);
const input = createInput(canvas);

let screen = 'title'; // title | play
let paused = false;
let t = 0;
let last = performance.now();

if (params.get('shot')) {
  const staged = stageShot(params.get('shot'), world);
  screen = staged.screen;
  window.__shotReady = true;
}

window.__emberfall = {
  world,
  get screen() { return screen; },
  get paused() { return paused; },
};

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  t += dt;
  const s = world.state;
  const raw = input.read();

  if (raw.mute) toggleMute();

  if (screen === 'title') {
    // A living backdrop behind the title: the vale idles at quarter speed.
    stepWorld(world, dt * 0.25, {
      mx: 0, my: 0, aimX: s.player.x + 60, aimY: s.player.y,
      swing: false, interact: false, eat: false, cook: false,
      fuel: false, torch: false, craft: null,
      start: false, restart: false, pause: false, mute: false,
    });
    if (raw.start) {
      ensureAudio();
      sfx.click();
      screen = 'play';
    }
  } else if (screen === 'play') {
    if (raw.pause && !s.over) paused = !paused;
    if (s.over && raw.restart) {
      world.reset();
      paused = false;
    } else if (s.won && !s.wonShown && raw.start) {
      s.wonShown = true;
    } else if (s.won && s.wonShown && raw.restart) {
      world.reset();
      paused = false;
    } else if (!paused && !s.over) {
      // The mouse aims on screen; the world steps in world coordinates.
      const cam = cameraOf(s);
      const stepped = { ...raw, aimX: raw.aimX + cam.x, aimY: raw.aimY + cam.y };
      stepWorld(world, dt, stepped);
    }
  }

  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  drawWorld(ctx, s, t, screen);
  if (screen === 'play') drawHud(ctx, s, t);
  if (screen === 'title') drawTitle(ctx, s);
  if (screen === 'play' && s.over) drawGameOver(ctx, s);
  if (screen === 'play' && s.won && !s.wonShown) drawVictory(ctx, s);
  if (screen === 'play' && paused) drawPaused(ctx);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
