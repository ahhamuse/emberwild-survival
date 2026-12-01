// The world: terrain, the day-night clock, and one fixed step that moves
// everything. The player, the wolves and the crafting rules live in their
// own files; this one grows the world and keeps its time.
import { DAY_LENGTH, PHASES, PLAYER, SCORE, WORLD_W, WORLD_H, GATHER } from './config.js';
import { createRandom } from './random.js';
import { createPlayer, updatePlayer, gatherTick, eatFood } from './player.js';
import { updateWolves, spawnPack, wolvesFlee } from './enemies.js';
import { RECIPES, canAfford, payCost, placementOk, nearestCampfire } from './crafting.js';

export const EVENT_OVER = 1;
export const EVENT_HIT = 2;
export const EVENT_PICKUP = 4;
export const EVENT_BUILD = 8;
export const EVENT_DAY = 16;

function phaseAt(t) {
  const dayT = t % DAY_LENGTH;
  for (const ph of PHASES) {
    if (dayT >= ph.from && dayT < ph.to) return ph.name;
  }
  return 'night';
}

/** How dark the world is, 0 in full daylight to 1 in deep night. */
export function darknessAt(t) {
  const dayT = t % DAY_LENGTH;
  if (dayT < 15) return 0.45 * (1 - dayT / 15);
  if (dayT < 75) return 0;
  if (dayT < 90) return 0.85 * ((dayT - 75) / 15);
  if (dayT < 135) return 0.85;
  return 0.85 * (1 - (dayT - 135) / 15);
}

export function clockLabel(t) {
  const dayT = t % DAY_LENGTH;
  const hour = Math.floor((dayT / DAY_LENGTH) * 24);
  const minute = Math.floor((((dayT / DAY_LENGTH) * 24) % 1) * 60);
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function scatter(rng, n, margin, avoid) {
  const spots = [];
  let guard = 0;
  while (spots.length < n && guard < n * 30) {
    guard += 1;
    const x = rng.range(margin, WORLD_W - margin);
    const y = rng.range(margin, WORLD_H - margin);
    if (avoid && avoid(x, y)) continue;
    if (spots.some((s) => Math.hypot(s.x - x, s.y - y) < 90)) continue;
    spots.push({ x, y });
  }
  return spots;
}

function growWorld(rng) {
  const pond = { x: rng.range(300, 1600), y: rng.range(300, 1150), r: rng.range(130, 180) };
  const avoidPond = (x, y) => Math.hypot(x - pond.x, y - pond.y) < pond.r + 70;
  const resources = [];
  for (const s of scatter(rng, 26, 70, avoidPond)) resources.push({ kind: 'tree', x: s.x, y: s.y, amount: GATHER.treeWood, max: GATHER.treeWood, sway: rng.range(0, 6.28) });
  for (const s of scatter(rng, 14, 70, avoidPond)) resources.push({ kind: 'rock', x: s.x, y: s.y, amount: GATHER.rockStone, max: GATHER.rockStone, sway: rng.range(0, 6.28) });
  for (const s of scatter(rng, 12, 70, avoidPond)) resources.push({ kind: 'bush', x: s.x, y: s.y, amount: GATHER.bushBerry, max: GATHER.bushBerry, sway: rng.range(0, 6.28) });
  const flowers = scatter(rng, 40, 60, avoidPond).map((s) => ({ ...s, hue: rng.pick(['#e8a0bf', '#f2d06b', '#c9a7f5', '#f5f5f5']) }));
  const tufts = scatter(rng, 90, 40, null).map((s) => ({ ...s, a: rng.range(0, 6.28) }));
  const clouds = [];
  for (let i = 0; i < 7; i += 1) clouds.push({ x: rng.range(0, WORLD_W), y: rng.range(0, 500), s: rng.range(0.7, 1.6), v: rng.range(4, 10) });
  return { pond, resources, flowers, tufts, clouds };
}

export function createWorld(rng) {
  const grown = growWorld(rng);
  const world = {
    rng,
    state: null,
  };
  world.state = freshState(world, grown);
  world.reset = () => {
    const grownAgain = growWorld(world.rng);
    world.state = freshState(world, grownAgain);
  };
  return world;
}

function freshState(world, grown) {
  return {
    rng: world.rng,
    time: 0,
    day: 1,
    phase: 'dawn',
    nightSpawned: false,
    player: createPlayer(WORLD_W / 2, WORLD_H / 2 + 120),
    pond: grown.pond,
    resources: grown.resources,
    flowers: grown.flowers,
    tufts: grown.tufts,
    clouds: grown.clouds,
    structures: [],
    wolves: [],
    particles: [],
    floats: [],
    events: [],
    rain: 0,
    rainTarget: 0,
    rainTimer: 8,
    score: 0,
    stats: { gathered: 0, built: 0, slain: 0, cooked: 0, eaten: 0 },
    banner: null,
    bannerTimer: 0,
    toast: null,
    toastTimer: 0,
    over: false,
  };
}

function setBanner(state, text, seconds = 3) {
  state.banner = text;
  state.bannerTimer = seconds;
}

function setToast(state, text, seconds = 2.2) {
  state.toast = text;
  state.toastTimer = seconds;
}

function addFloat(state, x, y, text, color) {
  state.floats.push({ x, y, text, color, ttl: 1.4 });
}

function burst(state, x, y, color, n, speed) {
  for (let i = 0; i < n; i += 1) {
    const a = state.rng.range(0, Math.PI * 2);
    const v = state.rng.range(speed * 0.4, speed);
    state.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30, ttl: state.rng.range(0.3, 0.7), color, size: state.rng.range(2, 4) });
  }
}

/** Dawn regrows the world: stumps sprout, bushes fruit again, the pond stays. */
function regrow(state) {
  for (const r of state.resources) r.amount = r.max;
}

export function swingHatchet(world) {
  const state = world.state;
  const p = state.player;
  if (p.swingTimer > 0 || state.over) return;
  p.swingTimer = PLAYER.swingCooldown;
  p.swingAngle = Math.atan2(p.dirY, p.dirX);
  let hitAny = false;
  for (const wolf of [...state.wolves]) {
    const dx = wolf.x - p.x;
    const dy = wolf.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d > PLAYER.swingRange + 14) continue;
    const ang = Math.atan2(dy, dx);
    let diff = Math.abs(ang - p.swingAngle);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    if (diff > PLAYER.swingArc / 2) continue;
    wolf.hp -= PLAYER.swingDamage;
    wolf.hurtTimer = 0.3;
    wolf.x += (dx / (d || 1)) * 22;
    wolf.y += (dy / (d || 1)) * 22;
    burst(state, wolf.x, wolf.y, '#e8e8e8', 6, 90);
    hitAny = true;
    if (wolf.hp <= 0) {
      state.wolves.splice(state.wolves.indexOf(wolf), 1);
      state.player.inv.meat = (state.player.inv.meat ?? 0) + 1;
      state.score += SCORE.wolf;
      state.stats.slain += 1;
      addFloat(state, wolf.x, wolf.y - 20, '+1 meat  +25', '#ffd166');
      setToast(state, 'Wolf down! +1 raw meat, +25 score');
    }
  }
  state.events.push({ type: hitAny ? 'swing-hit' : 'swing', x: p.x, y: p.y });
}

export function craftPlace(world, kind, x, y) {
  const state = world.state;
  const recipe = RECIPES[kind];
  if (!recipe || state.over) return 'Nothing to build.';
  if (!canAfford(state.player.inv, recipe.cost)) return `Need ${Object.entries(recipe.cost).map(([k, n]) => `${n} ${k}`).join(' + ')}.`;
  if (!placementOk(state, kind, x, y)) return 'No room here — find open ground.';
  payCost(state.player.inv, recipe.cost);
  state.structures.push({ kind, x, y, hp: recipe.hp, born: state.time });
  state.score += SCORE.build;
  state.stats.built += 1;
  burst(state, x, y, '#ffd166', 10, 70);
  setToast(state, `${recipe.name} built! (+15)`);
  state.events.push({ type: 'build', x, y });
  return null;
}

export function cookMeat(world) {
  const state = world.state;
  const p = state.player;
  if (state.over) return 'Too late to cook now.';
  if ((p.inv.meat ?? 0) <= 0) return 'No raw meat to cook.';
  const fire = nearestCampfire(state, p.x, p.y, 190);
  if (!fire) return 'Stand by a campfire to cook.';
  p.inv.meat -= 1;
  p.inv.cooked = (p.inv.cooked ?? 0) + 1;
  state.score += SCORE.cook;
  state.stats.cooked += 1;
  burst(state, fire.x, fire.y - 10, '#ff9f43', 12, 80);
  setToast(state, 'Roast meat cooked! (+10)');
  state.events.push({ type: 'cook', x: fire.x, y: fire.y });
  return null;
}

export function eatKind(world, kind) {
  const state = world.state;
  if (state.over) return;
  const msg = eatFood(state, kind);
  if (msg) {
    state.stats.eaten += 1;
    setToast(state, msg);
    state.events.push({ type: 'eat', x: state.player.x, y: state.player.y });
  }
  return msg;
}

/**
 * One fixed step. `mx, my` is the move direction, `gatherHeld` holds E.
 * Returns a bitmask of events for the frame (see EVENT_* above).
 */
export function stepWorld(world, dt, mx, my, gatherHeld) {
  const state = world.state;
  if (state.over) return 0;
  state.events.length = 0;
  let events = 0;
  state.time += dt;
  const dayT = state.time % DAY_LENGTH;

  // The clock: a new dawn ends the night, regrows the world, and pays out.
  const newDay = Math.floor(state.time / DAY_LENGTH) + 1;
  if (newDay !== state.day) {
    state.day = newDay;
    state.nightSpawned = false;
    wolvesFlee(state);
    regrow(state);
    state.score += SCORE.dawn;
    setBanner(state, `Day ${state.day} — You survived the night! (+50)`, 3.5);
    events |= EVENT_DAY;
    state.events.push({ type: 'dawn', day: state.day });
  }
  const phase = phaseAt(state.time);
  if (phase !== state.phase) {
    state.phase = phase;
    if (phase === 'dusk') {
      setBanner(state, 'Dusk — night is coming. Get to your fire.', 3);
      state.events.push({ type: 'dusk' });
    } else if (phase === 'night' && !state.nightSpawned) {
      state.nightSpawned = true;
      spawnPack(state);
      setBanner(state, `Night ${state.day} — the wolves are out!`, 3);
      state.events.push({ type: 'night' });
    }
  }

  // Weather drifts: rain comes and goes in slow waves.
  state.rainTimer -= dt;
  if (state.rainTimer <= 0) {
    state.rainTarget = state.rng.next() < 0.35 ? state.rng.range(0.25, 0.7) : 0;
    state.rainTimer = state.rng.range(9, 18);
  }
  state.rain += (state.rainTarget - state.rain) * dt * 0.4;
  for (const c of state.clouds) {
    c.x += c.v * dt;
    if (c.x > WORLD_W + 160) c.x = -160;
  }

  updatePlayer(state, dt, mx, my);
  const p = state.player;

  // Hunger always falls; an empty belly eats health instead.
  p.hunger = Math.max(0, p.hunger - PLAYER.hungerDrain * dt);
  if (p.hunger <= 0) p.hp = Math.max(0, p.hp - PLAYER.starveDps * dt);
  // A campfire's warmth mends the player standing close.
  const fire = nearestCampfire(state, p.x, p.y, 200);
  if (fire && p.hp > 0) p.hp = Math.min(PLAYER.maxHp, p.hp + PLAYER.fireRegen * dt);

  const yield_ = gatherTick(state, dt, gatherHeld);
  if (yield_) {
    state.score += SCORE.gather;
    state.stats.gathered += 1;
    addFloat(state, yield_.x, yield_.y - 24, `+1 ${yield_.kind}`, '#b7f5c9');
    state.events.push({ type: 'gather', kind: yield_.kind, x: yield_.x, y: yield_.y });
    events |= EVENT_PICKUP;
  }

  const wolfResults = updateWolves(state, dt);
  for (const { wolf, result } of wolfResults) {
    if (result === 'bite') {
      events |= EVENT_HIT;
      state.events.push({ type: 'bite', x: wolf.x, y: wolf.y });
      burst(state, p.x, p.y, '#ff6b6b', 8, 100);
      if (p.hp <= 0) {
        state.over = true;
        events |= EVENT_OVER;
      }
    } else if (result === 'burned') {
      state.score += SCORE.wolf;
      state.stats.slain += 1;
      addFloat(state, wolf.x, wolf.y - 20, 'Burned! +25', '#ffd166');
    }
  }
  if (p.hp <= 0 && !state.over) {
    state.over = true;
    events |= EVENT_OVER;
  }

  // Particles and floating words age out.
  for (let i = state.particles.length - 1; i >= 0; i -= 1) {
    const pt = state.particles[i];
    pt.ttl -= dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vy += 60 * dt;
    if (pt.ttl <= 0) state.particles.splice(i, 1);
  }
  for (let i = state.floats.length - 1; i >= 0; i -= 1) {
    const f = state.floats[i];
    f.ttl -= dt;
    f.y -= 26 * dt;
    if (f.ttl <= 0) state.floats.splice(i, 1);
  }
  if (state.bannerTimer > 0) state.bannerTimer -= dt;
  if (state.toastTimer > 0) state.toastTimer -= dt;
  return events;
}
