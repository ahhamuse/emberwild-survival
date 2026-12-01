// Crafting and building: the recipes, what they cost, and where they may go.
// A recipe is placed, not just owned: campfire, torch and wall are structures
// that stand in the world, light it, and hold the wolves back.
import { WORLD_W, WORLD_H } from './config.js';

export const RECIPES = {
  campfire: {
    name: 'Campfire',
    key: '1',
    cost: { wood: 5, stone: 3 },
    hint: 'Light that wolves fear. Stand near it to mend and to cook.',
    radius: 230,
    hp: 0,
  },
  wall: {
    name: 'Log Wall',
    key: '2',
    cost: { wood: 4 },
    hint: 'A stout wall. Wolves chew through it, but it buys time.',
    radius: 0,
    hp: 40,
  },
  torch: {
    name: 'Torch',
    key: '3',
    cost: { wood: 2, stone: 1 },
    hint: 'A small standing light for the dark corners.',
    radius: 130,
    hp: 0,
  },
};

export const RECIPE_ORDER = ['campfire', 'wall', 'torch'];

export function canAfford(inv, cost) {
  for (const kind of Object.keys(cost)) {
    if ((inv[kind] ?? 0) < cost[kind]) return false;
  }
  return true;
}

export function payCost(inv, cost) {
  for (const kind of Object.keys(cost)) inv[kind] -= cost[kind];
}

export function costText(cost) {
  return Object.entries(cost)
    .map(([kind, n]) => `${n} ${kind}`)
    .join(' + ');
}

/** A structure needs open ground: inside the world, clear of water, clear of other structures and resources. */
export function placementOk(state, kind, x, y) {
  const margin = 34;
  if (x < margin || y < margin || x > WORLD_W - margin || y > WORLD_H - margin) return false;
  if (state.pond && Math.hypot(x - state.pond.x, y - state.pond.y) < state.pond.r + 30) return false;
  for (const s of state.structures) {
    if (Math.hypot(x - s.x, y - s.y) < 56) return false;
  }
  for (const r of state.resources) {
    if (r.amount > 0 && Math.hypot(x - r.x, y - r.y) < 52) return false;
  }
  if (Math.hypot(x - state.player.x, y - state.player.y) < 40) return false;
  return true;
}

/** The nearest campfire to a point, or null. */
export function nearestCampfire(state, x, y, maxDist = Infinity) {
  let best = null;
  let bestD = maxDist;
  for (const s of state.structures) {
    if (s.kind !== 'campfire') continue;
    const d = Math.hypot(x - s.x, y - s.y);
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}
