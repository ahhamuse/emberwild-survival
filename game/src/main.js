// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between four screens:
// title, play, paused and game over.
//
// ?seed=N fixes the world. ?shot=day|night|build|dawn (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, stepWorld, swingHatchet, craftPlace, cookMeat, eatKind, EVENT_OVER, EVENT_HIT } from './world.js';
import { createInput } from './input.js';
import { sfx, unlockAudio, toggleMute } from './audio.js';
import { createRenderer, cameraFor, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';
import { RECIPES, RECIPE_ORDER } from './crafting.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  const ui = { best: world.state.score, blueprint: scene.blueprint ?? null, mouseWorld: null };
  // The build scene's ghost preview sits where the player points: beside the fire.
  if (scene.blueprint) {
    const fire = world.state.structures.find((s) => s.kind === 'campfire');
    if (fire) ui.mouseWorld = { x: fire.x + 150, y: fire.y - 60 };
  }
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, ui);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let blueprint = null;

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    blueprint = null;
    screen = SCREEN_PLAY;
    announce('Playing Emberwild. Gather wood, stone and berries before nightfall.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    sfx.gameover();
    announce(`Game over. Score ${world.state.score}. Best ${best}.`);
  }

  function placeBlueprint(wx, wy) {
    if (!blueprint) return;
    const msg = craftPlace(world, blueprint, wx, wy);
    if (msg) {
      announce(msg);
    } else {
      sfx.craft();
      blueprint = null;
    }
  }

  function handleKeys() {
    for (const code of input.takePressed()) {
      if (code === 'Enter' || code === 'Space') {
        unlockAudio();
        if (screen === SCREEN_TITLE || screen === SCREEN_OVER) startGame();
        else if (screen === SCREEN_PAUSED) screen = SCREEN_PLAY;
        else if (screen === SCREEN_PLAY && code === 'Space') swingHatchet(world);
        continue;
      }
      if (screen !== SCREEN_PLAY) continue;
      if (code === 'KeyP' || code === 'Escape') {
        if (blueprint) blueprint = null;
        else {
          screen = SCREEN_PAUSED;
          announce('Paused.');
        }
      } else if (code === 'KeyM') {
        const muted = toggleMute();
        announce(muted ? 'Sound off.' : 'Sound on.');
      } else if (code === 'KeyQ') {
        const eaten = eatKind(world, 'berry');
        if (eaten) sfx.eat();
      } else if (code === 'KeyF') {
        const msg = cookMeat(world);
        if (!msg) sfx.cook();
        else announce(msg);
      } else if (code === 'Digit1' || code === 'Digit2' || code === 'Digit3') {
        const kind = RECIPE_ORDER[Number(code.slice(-1)) - 1];
        blueprint = blueprint === kind ? null : kind;
        if (blueprint) announce(`${RECIPES[kind].name}: click open ground to place it.`);
      }
    }
    const click = input.takeClick();
    if (click) {
      unlockAudio();
      if (screen === SCREEN_TITLE || screen === SCREEN_OVER) startGame();
      else if (screen === SCREEN_PLAY) {
        if (blueprint) placeBlueprint(click.x, click.y);
        else {
          const p = world.state.player;
          const dx = click.x - p.x;
          const dy = click.y - p.y;
          const d = Math.hypot(dx, dy) || 1;
          p.dirX = dx / d;
          p.dirY = dy / d;
          swingHatchet(world);
          sfx.swing();
        }
      }
    }
  }

  function playEvents(events, prevWolves) {
    if (events & EVENT_HIT) sfx.hurt();
    for (const e of world.state.events) {
      if (e.type === 'gather') sfx.chop();
      else if (e.type === 'night') sfx.growl();
      else if (e.type === 'dusk') sfx.dusk();
      else if (e.type === 'dawn') sfx.dawn();
      else if (e.type === 'swing-hit') sfx.hit();
      else if (e.type === 'build') sfx.craft();
    }
    if (world.state.wolves.length > prevWolves && world.state.phase === 'night') sfx.growl();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleKeys();
    if (screen === SCREEN_TITLE) {
      // The title lives over a slow dawn world.
      stepWorld(world, STEP, 0, 0, false);
      if (world.state.time > 14) world.reset();
    } else if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP) {
        const dir = input.direction();
        const prevWolves = world.state.wolves.length;
        const events = stepWorld(world, STEP, dir.x, dir.y, input.gatherHeld());
        playEvents(events, prevWolves);
        accumulator -= STEP;
        if (events & EVENT_OVER) {
          endGame();
          break;
        }
      }
    } else {
      accumulator = 0;
    }
    // Mouse position in world space, for the build ghost.
    const m = input.mouse();
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    const cam = cameraFor(world.state);
    input.setMouseWorld(cam.x + m.x * scaleX, cam.y + m.y * scaleY);
    renderer.draw(world.state, screen, {
      best,
      blueprint,
      mouseWorld: { x: cam.x + m.x * scaleX, y: cam.y + m.y * scaleY },
    });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Emberwild. Press Enter or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
