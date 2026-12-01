// The wolves: the threat on screen. They come with the night, hunt the
// player, chew through log walls in their way, and will not walk into a
// campfire's glow unless the night is old and they are desperate. At dawn
// they melt back into the treeline.
import { WOLF, PLAYER, wolvesForNight } from './config.js';
import { nearestCampfire } from './crafting.js';

export function createWolf(x, y, hp = WOLF.hp) {
  return { x, y, hp, attackCd: 0, hurtTimer: 0, howl: 0, wanderA: 0 };
}

/** Where tonight's pack comes from: the world's edge, away from the player. */
export function spawnPack(state) {
  const n = wolvesForNight(state.day);
  const spawned = [];
  for (let i = 0; i < n; i += 1) {
    let x;
    let y;
    let tries = 0;
    do {
      const edge = state.rng.int(0, 3);
      if (edge === 0) { x = state.rng.range(60, 1860); y = 60; }
      else if (edge === 1) { x = state.rng.range(60, 1860); y = 1380; }
      else if (edge === 2) { x = 60; y = state.rng.range(60, 1380); }
      else { x = 1860; y = state.rng.range(60, 1380); }
      tries += 1;
    } while (Math.hypot(x - state.player.x, y - state.player.y) < 420 && tries < 12);
    const wolf = createWolf(x, y);
    state.wolves.push(wolf);
    spawned.push(wolf);
  }
  return spawned;
}

/** One wolf's step. Returns 'bite' when it lands a bite on the player. */
export function updateWolf(state, wolf, dt) {
  const p = state.player;
  if (wolf.attackCd > 0) wolf.attackCd -= dt;
  if (wolf.hurtTimer > 0) wolf.hurtTimer -= dt;
  if (wolf.howl > 0) wolf.howl -= dt;

  const dx = p.x - wolf.x;
  const dy = p.y - wolf.y;
  const dist = Math.hypot(dx, dy) || 1;
  const speed = state.day >= 3 ? WOLF.speedLate : WOLF.speed;
  let mx = dx / dist;
  let my = dy / dist;

  // A wall between wolf and player gets chewed, not walked through.
  let wall = null;
  for (const s of state.structures) {
    if (s.kind !== 'wall') continue;
    if (Math.hypot(wolf.x - s.x, wolf.y - s.y) < 34) wall = s;
  }
  if (wall) {
    if (wolf.attackCd <= 0) {
      wall.hp -= 8;
      wolf.attackCd = WOLF.biteCooldown;
      state.events.push({ type: 'wall-hit', x: wall.x, y: wall.y });
      if (wall.hp <= 0) state.structures.splice(state.structures.indexOf(wall), 1);
    }
    return null;
  }

  // Firelight holds them at the edge of the glow; a desperate wolf (night 3
  // or later) still closes in, and burns for it.
  const fire = nearestCampfire(state, wolf.x, wolf.y);
  const fireDist = fire ? Math.hypot(wolf.x - fire.x, wolf.y - fire.y) : Infinity;
  if (fire && fireDist < WOLF.fireKeepOut) {
    if (state.day < 3) {
      // Circle the fire at its edge instead of walking in.
      const ang = Math.atan2(wolf.y - fire.y, wolf.x - fire.x) + dt * 0.9;
      const tx = fire.x + Math.cos(ang) * (WOLF.fireKeepOut + 12);
      const ty = fire.y + Math.sin(ang) * (WOLF.fireKeepOut + 12);
      const tdx = tx - wolf.x;
      const tdy = ty - wolf.y;
      const td = Math.hypot(tdx, tdy) || 1;
      wolf.x += (tdx / td) * speed * 0.55 * dt;
      wolf.y += (tdy / td) * speed * 0.55 * dt;
      return null;
    }
    wolf.hp -= WOLF.fireDps * dt;
    if (wolf.hp <= 0) return 'burned';
  }

  // Torch glow is a smaller no-go.
  for (const s of state.structures) {
    if (s.kind !== 'torch') continue;
    const d = Math.hypot(wolf.x - s.x, wolf.y - s.y);
    if (d < WOLF.torchKeepOut && dist > 120) {
      const ax = (wolf.x - s.x) / (d || 1);
      const ay = (wolf.y - s.y) / (d || 1);
      mx = (mx + ax) / 2;
      my = (my + ay) / 2;
    }
  }

  if (dist > WOLF.biteRange) {
    wolf.x += mx * speed * dt;
    wolf.y += my * speed * dt;
  } else if (wolf.attackCd <= 0) {
    wolf.attackCd = WOLF.biteCooldown;
    p.hp = Math.max(0, p.hp - WOLF.bite);
    p.hurtTimer = 0.5;
    const kx = dx / dist;
    const ky = dy / dist;
    p.x = Math.min(1904, Math.max(16, p.x + kx * 26));
    p.y = Math.min(1424, Math.max(16, p.y + ky * 26));
    return 'bite';
  }
  return null;
}

/** The pack's step: move every wolf, drop the dead, report what happened. */
export function updateWolves(state, dt) {
  const results = [];
  for (let i = state.wolves.length - 1; i >= 0; i -= 1) {
    const wolf = state.wolves[i];
    const r = updateWolf(state, wolf, dt);
    if (r) results.push({ wolf, result: r });
    if (wolf.hp <= 0) {
      state.wolves.splice(i, 1);
      if (r !== 'burned') state.player.inv.meat = (state.player.inv.meat ?? 0) + 1;
    }
  }
  return results;
}

/** At dawn the pack leaves: wolves trot off and fade. */
export function wolvesFlee(state) {
  state.wolves.length = 0;
}
