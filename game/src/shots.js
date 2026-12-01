// The screenshot scenes behind ?shot=day|night|build|dawn. Each one plays the
// real rules forward from a fresh world for a fixed stretch, steered by a
// simple autopilot (gather what the night needs, raise a campfire before
// dusk, stand in its light and swing at what comes), so the frame is what a
// real game looks like and the same seed always gives the same frame.
import { STEP, PLAYER, DAY_LENGTH } from './config.js';
import { stepWorld, swingHatchet, craftPlace, cookMeat, eatKind, EVENT_OVER } from './world.js';
import { nearestGatherable } from './player.js';
import { SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const SAMPLE = STEP;

/** The nearest resource of a kind the autopilot still needs. */
function nearestOf(state, kind) {
  const p = state.player;
  let best = null;
  let bestD = Infinity;
  for (const r of state.resources) {
    if (r.kind !== kind || r.amount <= 0) continue;
    const d = Math.hypot(r.x - p.x, r.y - p.y);
    if (d < bestD) {
      bestD = d;
      best = r;
    }
  }
  return best;
}

function nearestWolf(state) {
  const p = state.player;
  let best = null;
  let bestD = Infinity;
  for (const w of state.wolves) {
    const d = Math.hypot(w.x - p.x, w.y - p.y);
    if (d < bestD) {
      bestD = d;
      best = w;
    }
  }
  return best;
}

function hasFire(state) {
  return state.structures.some((s) => s.kind === 'campfire');
}

function moveToward(state, tx, ty) {
  const p = state.player;
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 6) return { x: 0, y: 0 };
  return { x: dx / d, y: dy / d };
}

/**
 * One autopilot decision for this step: where to walk, and which verb to use.
 * It gathers wood and stone first, raises a campfire before dusk, eats when
 * hungry, and fights at the fire's edge once the wolves arrive. `pilot` is
 * scratch state for the run: when the player stops making progress toward a
 * target, it sidesteps around whatever is in the way.
 */
function autopilot(world, pilot) {
  const state = world.state;
  const p = state.player;
  const wolf = nearestWolf(state);
  const fire = state.structures.find((s) => s.kind === 'campfire');

  // Stuck against something: sidestep for a moment instead of pushing at it.
  const moved = Math.hypot(p.x - pilot.lx, p.y - pilot.ly);
  pilot.lx = p.x;
  pilot.ly = p.y;
  if (pilot.sidestep > 0) {
    pilot.sidestep -= 1;
    return { x: -pilot.sy * pilot.sign, y: pilot.sx * pilot.sign, gather: false };
  }
  if (moved < 0.5 && pilot.wantMove) {
    pilot.stuck += 1;
    if (pilot.stuck > 90) {
      pilot.stuck = 0;
      pilot.sidestep = 40;
      pilot.sign = pilot.sign > 0 ? -1 : 1;
      pilot.sx = p.dirX;
      pilot.sy = p.dirY;
      return { x: -pilot.sy * pilot.sign, y: pilot.sx * pilot.sign, gather: false };
    }
  } else {
    pilot.stuck = 0;
  }
  pilot.wantMove = false;

  // A wolf in swing range: face it and swing.
  if (wolf && Math.hypot(wolf.x - p.x, wolf.y - p.y) < PLAYER.swingRange) {
    p.dirX = (wolf.x - p.x) / (Math.hypot(wolf.x - p.x, wolf.y - p.y) || 1);
    p.dirY = (wolf.y - p.y) / (Math.hypot(wolf.x - p.x, wolf.y - p.y) || 1);
    swingHatchet(world);
    return { x: 0, y: 0, gather: false };
  }
  // Night: hold the fire. A wolf closing in gets met halfway.
  if (state.phase === 'night' && fire) {
    if (wolf && Math.hypot(wolf.x - p.x, wolf.y - p.y) < 190) {
      pilot.wantMove = true;
      return { ...moveToward(state, wolf.x, wolf.y), gather: false };
    }
    if (Math.hypot(fire.x - p.x, fire.y - p.y) > 70) {
      pilot.wantMove = true;
      return { ...moveToward(state, fire.x, fire.y), gather: false };
    }
    if ((p.inv.meat ?? 0) > 0) cookMeat(world);
    return { x: 0, y: 0, gather: false };
  }
  // Hungry and fed: eat.
  if (p.hunger < 45 && (p.inv.berry ?? 0) > 0) eatKind(world, 'berry');
  // Dusk and no fire yet: build one where we stand, or gather for it.
  if ((state.phase === 'dusk' || state.phase === 'day') && !hasFire(state)) {
    if ((p.inv.wood ?? 0) >= 5 && (p.inv.stone ?? 0) >= 3) {
      craftPlace(world, 'campfire', p.x + 40, p.y);
      return { x: 0, y: 0, gather: false };
    }
  }
  // Gather what is needed most: wood, then stone, then berries.
  const want = (p.inv.wood ?? 0) < 8 ? 'tree' : (p.inv.stone ?? 0) < 5 ? 'rock' : 'bush';
  const target = nearestOf(state, want) ?? nearestGatherable(state);
  if (target) {
    const d = Math.hypot(target.x - p.x, target.y - p.y);
    if (d < 60) return { x: 0, y: 0, gather: true };
    pilot.wantMove = true;
    return { ...moveToward(state, target.x, target.y), gather: false };
  }
  return { x: 0, y: 0, gather: false };
}

function runFor(world, seconds) {
  const pilot = { lx: world.state.player.x, ly: world.state.player.y, stuck: 0, sidestep: 0, sign: 1, sx: 0, sy: 1, wantMove: false };
  for (let i = 0; i < seconds / SAMPLE; i += 1) {
    const a = autopilot(world, pilot);
    if (stepWorld(world, SAMPLE, a.x, a.y, a.gather) & EVENT_OVER) break;
  }
}

/** Walk the player to a spot and hold there (gathering if asked), so the frame shows what matters. */
function poseToward(world, tx, ty, seconds, gather) {
  for (let i = 0; i < seconds / SAMPLE; i += 1) {
    const p = world.state.player;
    const d = Math.hypot(tx - p.x, ty - p.y);
    let a;
    if (gather && d < 62) a = { x: 0, y: 0, gather: true };
    else if (d < 46) a = { x: 0, y: 0, gather: false };
    else a = { ...moveToward(world.state, tx, ty), gather: false };
    if (stepWorld(world, SAMPLE, a.x, a.y, a.gather) & EVENT_OVER) break;
    if (gather && p.gatherTarget && p.gatherProgress > 0.25) break;
  }
}

/** The nearest living tree to the campfire, for a frame with fire and gathering in it. */
function nearestTreeNearFire(state) {
  const fire = state.structures.find((s) => s.kind === 'campfire');
  if (!fire) return null;
  let best = null;
  let bestD = Infinity;
  for (const r of state.resources) {
    if (r.kind !== 'tree' || r.amount <= 0) continue;
    const d = Math.hypot(r.x - fire.x, r.y - fire.y);
    if (d < bestD && d < 520) {
      bestD = d;
      best = r;
    }
  }
  return best;
}

/**
 * Set `world` to the named scene and return the screen to draw over it.
 * day: mid-afternoon, mid-gather, pack filling up.
 * night: first night, fire lit, wolves closing in at the edge of the light.
 * build: dusk, a wall going up beside the fire, blueprint in hand.
 * dawn: the morning after night one, fire still burning, score on the board.
 */
export function stageShot(name, world) {
  world.reset();
  if (name === 'day') {
    runFor(world, 52);
    // End the frame beside the fire, mid-gather on a tree near it.
    const tree = nearestTreeNearFire(world.state);
    if (tree) poseToward(world, tree.x, tree.y, 14, true);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'night') {
    runFor(world, 97);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'build') {
    runFor(world, 80);
    // Raise one wall beside the fire and keep the torch blueprint in hand.
    const state = world.state;
    const fire = state.structures.find((s) => s.kind === 'campfire');
    if (fire && (state.player.inv.wood ?? 0) >= 4) {
      craftPlace(world, 'wall', fire.x + 90, fire.y + 30);
      // Stand by the new wall, so fire, wall and ghost are all in frame.
      poseToward(world, fire.x + 40, fire.y + 90, 10, false);
    }
    return { screen: SCREEN_PLAY, blueprint: 'torch' };
  }
  if (name === 'dawn') {
    runFor(world, DAY_LENGTH + 6);
    // Morning after: drift back to the fire that carried the night.
    const fire = world.state.structures.find((s) => s.kind === 'campfire');
    if (fire) poseToward(world, fire.x + 90, fire.y + 40, 6, false);
    return { screen: SCREEN_PLAY };
  }
  // Anything else is the title over a fresh dawn world.
  runFor(world, 4);
  return { screen: SCREEN_TITLE };
}
