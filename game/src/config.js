// Emberfall Vale — tuning constants shared by the world, the renderer and the
// screenshot autopilot. One place holds every number a balance pass would touch.
export const VIEW_W = 1280;
export const VIEW_H = 720;
export const WORLD_W = 2600;
export const WORLD_H = 1800;

// One full day/night cycle, in seconds of play. Time of day runs 0..1:
// 0.00-0.60 daylight, 0.60-0.70 dusk, 0.70-0.96 night, 0.96-1.00 dawn.
export const DAY_SECONDS = 120;
export const DAY_FRACTION = 0.6;
export const DUSK_FRACTION = 0.7;
export const NIGHT_FRACTION = 0.96;
export const WIN_DAY = 6; // surviving to the dawn of day 6 wins the run

export const PLAYER_SPEED = 178;
export const PLAYER_RADIUS = 16;
export const HATCHET_RANGE = 62;
export const HATCHET_ARC = 1.9; // radians either side of the aim
export const HATCHET_DAMAGE = 12;
export const HATCHET_COOLDOWN = 0.34;

export const HOUND_SPEED = 126;
export const HOUND_HP = 30;
export const HOUND_DAMAGE = 8;
export const HOUND_BITE_COOLDOWN = 1.0;
export const HOUND_SPAWN_INTERVAL = 14; // seconds between night spawns
export const FIRE_KEEP_OUT = 150; // hounds will not close inside a lit fire's glow

export const COSTS = {
  fire: { wood: 5, stone: 3 },
  torch: { wood: 1, fibre: 1 },
  palisade: { wood: 4 },
};
export const FIRE_FUEL_SECONDS = 45; // one wood buys this many seconds of flame
export const TORCH_SECONDS = 90;
export const FIRE_LIGHT_RADIUS = 300;
export const TORCH_LIGHT_RADIUS = 190;

// Drains per second. Hunger is the clock that forces you out to gather; warmth
// is the clock that forces you back to the fire at night.
export const HUNGER_DRAIN_DAY = 0.42;
export const HUNGER_DRAIN_NIGHT = 0.62;
export const WARMTH_DRAIN_NIGHT = 2.4;
export const WARMTH_RESTORE_DAY = 1.6;
export const HEALTH_DRAIN_STARVING = 3.0;
export const HEALTH_DRAIN_FREEZING = 2.0;
export const HEALTH_REGEN = 1.1; // only while fed and warm

export const FOOD = {
  berry: { hunger: 14, health: 0 },
  cooked: { hunger: 38, health: 9 },
  meat: { hunger: 16, health: -4 }, // raw meat fills the belly and costs a little health
};

// Node yields and toughness.
export const NODE = {
  pine: { hp: 3, yields: { wood: 2, fibre: 1 } },
  rock: { hp: 3, yields: { stone: 2 } },
  bush: { hp: 1, yields: { berry: 3 } },
};

export const ITEM_ORDER = ['wood', 'stone', 'fibre', 'berry', 'meat', 'cooked', 'torch'];
export const ITEM_LABEL = {
  wood: 'Wood', stone: 'Stone', fibre: 'Fibre', berry: 'Berry',
  meat: 'Raw Meat', cooked: 'Roast', torch: 'Torch',
};
export const ITEM_COLOR = {
  wood: '#b07a3e', stone: '#9aa0a8', fibre: '#c9b458', berry: '#d84a6a',
  meat: '#c96a5a', cooked: '#e08a3c', torch: '#f2b13c',
};
