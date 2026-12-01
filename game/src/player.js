// The player: walking, gathering, eating, swinging the hatchet.
// Movement collides with tree trunks, rocks, walls and the world's edge, and
// wading through the pond is slow.
import { PLAYER, WORLD_W, WORLD_H, FOOD } from './config.js';

export function createPlayer(x, y) {
  return {
    x,
    y,
    dirX: 0,
    dirY: 1,
    facing: 1,
    hp: PLAYER.maxHp,
    hunger: PLAYER.maxHunger,
    inv: { wood: 0, stone: 0, berry: 0, meat: 0, cooked: 0 },
    gatherTarget: null,
    gatherProgress: 0,
    swingTimer: 0,
    swingAngle: 0,
    hurtTimer: 0,
    moving: false,
  };
}

function solids(state) {
  const list = [];
  for (const res of state.resources) {
    if (res.amount <= 0 || res.kind === 'bush') continue;
    list.push({ x: res.x, y: res.y, r: PLAYER.radius + 17 });
  }
  for (const s of state.structures) {
    if (s.kind === 'wall') list.push({ x: s.x, y: s.y, r: PLAYER.radius + 24 });
    else list.push({ x: s.x, y: s.y, r: PLAYER.radius + 14 });
  }
  return list;
}

function blockedAt(state, x, y) {
  const r = PLAYER.radius;
  if (x < r || y < r || x > WORLD_W - r || y > WORLD_H - r) return true;
  for (const s of solids(state)) {
    if (Math.hypot(x - s.x, y - s.y) < s.r) return true;
  }
  return false;
}

/** Push the player out of anything solid, so they slide around trunks and walls instead of wedging against them. */
function pushOut(state) {
  const p = state.player;
  for (const s of solids(state)) {
    const dx = p.x - s.x;
    const dy = p.y - s.y;
    const d = Math.hypot(dx, dy);
    if (d < s.r && d > 0.01) {
      p.x = s.x + (dx / d) * s.r;
      p.y = s.y + (dy / d) * s.r;
    }
  }
}

export function inPond(state, x, y) {
  return state.pond && Math.hypot(x - state.pond.x, y - state.pond.y) < state.pond.r;
}

export function updatePlayer(state, dt, mx, my) {
  const p = state.player;
  const len = Math.hypot(mx, my);
  p.moving = len > 0.01;
  if (p.moving) {
    const nx = mx / (len || 1);
    const ny = my / (len || 1);
    p.dirX = nx;
    p.dirY = ny;
    if (Math.abs(nx) > 0.2) p.facing = nx > 0 ? 1 : -1;
    let speed = PLAYER.speed * (inPond(state, p.x, p.y) ? 0.55 : 1);
    const stepX = nx * speed * dt;
    const stepY = ny * speed * dt;
    if (!blockedAt(state, p.x + stepX, p.y)) p.x += stepX;
    if (!blockedAt(state, p.x, p.y + stepY)) p.y += stepY;
    pushOut(state);
    p.gatherTarget = null;
    p.gatherProgress = 0;
  }
  if (p.swingTimer > 0) p.swingTimer -= dt;
  if (p.hurtTimer > 0) p.hurtTimer -= dt;
}

/** The nearest resource the player can gather from where they stand. */
export function nearestGatherable(state) {
  const p = state.player;
  let best = null;
  let bestD = PLAYER.gatherRange;
  for (const res of state.resources) {
    if (res.amount <= 0) continue;
    const d = Math.hypot(res.x - p.x, res.y - p.y);
    if (d < bestD) {
      bestD = d;
      best = res;
    }
  }
  return best;
}

/**
 * Hold-to-gather: returns the yield ({kind, n}) when a gather finishes, else
 * null. Gathering a tree or rock dry leaves a stump or rubble that grows back
 * at dawn; a bush keeps its branches and regrows berries.
 */
export function gatherTick(state, dt, held) {
  const p = state.player;
  if (!held) {
    p.gatherTarget = null;
    p.gatherProgress = 0;
    return null;
  }
  const target = nearestGatherable(state);
  if (!target) {
    p.gatherTarget = null;
    p.gatherProgress = 0;
    return null;
  }
  if (p.gatherTarget !== target) {
    p.gatherTarget = target;
    p.gatherProgress = 0;
  }
  p.gatherProgress += dt / PLAYER.gatherTime;
  if (p.gatherProgress < 1) return null;
  p.gatherProgress = 0;
  target.amount -= 1;
  const kind = target.kind === 'tree' ? 'wood' : target.kind === 'rock' ? 'stone' : 'berry';
  p.inv[kind] = (p.inv[kind] ?? 0) + 1;
  return { kind, n: 1, x: target.x, y: target.y };
}

/** Eat from the pack. Returns a message for the HUD, or null when impossible. */
export function eatFood(state, kind) {
  const p = state.player;
  const food = FOOD[kind];
  if (!food) return null;
  const key = kind === 'berry' ? 'berry' : kind === 'meatRaw' ? 'meat' : 'cooked';
  if ((p.inv[key] ?? 0) <= 0) return null;
  p.inv[key] -= 1;
  p.hunger = Math.min(100, p.hunger + food.hunger);
  p.hp = Math.min(PLAYER.maxHp, Math.max(0, p.hp + food.hp));
  return key === 'berry' ? 'Ate a berry (+25 food)' : key === 'meat' ? 'Ate raw meat (+12 food, -5 health)' : 'Ate roast meat (+40 food, +12 health)';
}
