// Emberwild tuning: every number the game plays by, in one place.
// A top-down survival game: gather by day, build a fire, survive the wolves
// that come with the night. One full day is DAY_LENGTH seconds.
export const VIEW_W = 1280;
export const VIEW_H = 800;
export const WORLD_W = 1920;
export const WORLD_H = 1440;
export const TILE = 48;
export const STEP = 1 / 60;

// A day runs dawn -> day -> dusk -> night, then the next dawn.
export const DAY_LENGTH = 150;
export const PHASES = [
  { name: 'dawn', from: 0, to: 15 },
  { name: 'day', from: 15, to: 75 },
  { name: 'dusk', from: 75, to: 90 },
  { name: 'night', from: 90, to: 150 },
];

export const PLAYER = {
  speed: 178,
  radius: 16,
  maxHp: 100,
  maxHunger: 100,
  // Hunger drains from full to empty in about four and a half minutes.
  hungerDrain: 100 / 270,
  starveDps: 2,
  fireRegen: 1.5,
  gatherRange: 78,
  gatherTime: 0.7,
  swingRange: 96,
  swingArc: 1.9,
  swingDamage: 25,
  swingCooldown: 0.45,
};

export const WOLF = {
  hp: 50,
  speed: 118,
  speedLate: 130,
  bite: 12,
  biteCooldown: 1.0,
  biteRange: 36,
  aggroRange: 460,
  // A wolf will not walk into a campfire's glow unless it is desperate.
  fireKeepOut: 150,
  torchKeepOut: 88,
  fireDps: 4,
};

export const GATHER = {
  treeWood: 3,
  rockStone: 3,
  bushBerry: 3,
};

export const FOOD = {
  berry: { hunger: 25, hp: 6 },
  meatRaw: { hunger: 12, hp: -5 },
  meatCooked: { hunger: 40, hp: 12 },
};

// What a wolf pack looks like each night: night 1 brings two, later nights
// one more each, up to five.
export function wolvesForNight(day) {
  return Math.min(1 + day, 5);
}

export const SCORE = {
  gather: 10,
  wolf: 25,
  build: 15,
  dawn: 50,
  cook: 10,
};

export const BEST_KEY = 'emberwild-best-score';
