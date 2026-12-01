// The renderer: one canvas, painted every frame. The world is drawn in
// world space under a camera that follows the player; the HUD is drawn in
// screen space on top; night is a darkness layer with holes cut where the
// lights are. All art is drawn here, in code: no image files, nothing to
// load, so the game is its own art.
import { VIEW_W, VIEW_H, WORLD_W, WORLD_H, PLAYER } from './config.js';
import { darknessAt, clockLabel } from './world.js';
import { RECIPES, RECIPE_ORDER, placementOk } from './crafting.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

/** The camera, shared with the game loop so a click lands where it points. */
export function cameraFor(state) {
  const p = state.player;
  const cx = Math.max(VIEW_W / 2 - 40, Math.min(WORLD_W - VIEW_W / 2 + 40, p.x));
  const cy = Math.max(VIEW_H / 2 - 40, Math.min(WORLD_H - VIEW_H / 2 + 40, p.y));
  return { x: cx - VIEW_W / 2, y: cy - VIEW_H / 2 };
}

const GRASS = '#69a24b';
const GRASS_DARK = '#5c8f41';
const GRASS_LIGHT = '#79b356';
const DIRT = '#8a6b46';

function hash2(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return (((h ^ (h >> 16)) >>> 0) % 1000) / 1000;
}

export function createRenderer(canvas) {
  canvas.width = VIEW_W;
  canvas.height = VIEW_H;
  const g = canvas.getContext('2d');
  const dark = document.createElement('canvas');
  dark.width = VIEW_W;
  dark.height = VIEW_H;
  const dg = dark.getContext('2d');
  let groundFor = null;
  let ground = null;

  function buildGround(state) {
    ground = document.createElement('canvas');
    ground.width = WORLD_W;
    ground.height = WORLD_H;
    const c = ground.getContext('2d');
    c.fillStyle = GRASS;
    c.fillRect(0, 0, WORLD_W, WORLD_H);
    for (let ty = 0; ty < WORLD_H / 48; ty += 1) {
      for (let tx = 0; tx < WORLD_W / 48; tx += 1) {
        const h = hash2(tx, ty);
        if (h < 0.12) {
          c.fillStyle = h < 0.06 ? '#619748' : '#71ab54';
          c.fillRect(tx * 48, ty * 48, 48, 48);
        }
        if (h > 0.95) {
          c.fillStyle = DIRT;
          c.beginPath();
          c.ellipse(tx * 48 + 24, ty * 48 + 24, 16 + h * 8, 10 + h * 6, h * 3, 0, Math.PI * 2);
          c.fill();
        }
      }
    }
    for (const t of state.tufts) {
      c.strokeStyle = 'rgba(40, 90, 30, 0.55)';
      c.lineWidth = 2;
      for (let i = -1; i <= 1; i += 1) {
        c.beginPath();
        c.moveTo(t.x + i * 5, t.y);
        c.lineTo(t.x + i * 5 + Math.cos(t.a + i) * 4, t.y - 9);
        c.stroke();
      }
    }
    for (const f of state.flowers) {
      c.fillStyle = f.hue;
      c.beginPath();
      c.arc(f.x, f.y, 3.5, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#f7e14a';
      c.beginPath();
      c.arc(f.x, f.y, 1.5, 0, Math.PI * 2);
      c.fill();
    }
    groundFor = state;
  }

  function drawTree(c, r, t) {
    const sway = Math.sin(t * 0.9 + r.sway) * 3;
    c.fillStyle = '#6b4a2f';
    c.fillRect(r.x - 5, r.y - 8, 10, 26);
    c.fillStyle = '#3f7d33';
    c.beginPath();
    c.arc(r.x + sway, r.y - 26, 24, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#4c9439';
    c.beginPath();
    c.arc(r.x - 10 + sway, r.y - 16, 15, 0, Math.PI * 2);
    c.arc(r.x + 11 + sway, r.y - 18, 14, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#5da744';
    c.beginPath();
    c.arc(r.x - 4 + sway, r.y - 34, 12, 0, Math.PI * 2);
    c.fill();
    if (r.amount <= 0) {
      c.fillStyle = '#7a5a38';
      c.beginPath();
      c.ellipse(r.x, r.y + 14, 14, 6, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#c9a06a';
      c.beginPath();
      c.ellipse(r.x, r.y + 13, 9, 4, 0, 0, Math.PI * 2);
      c.fill();
    }
  }

  function drawRock(c, r) {
    c.fillStyle = '#8d8d94';
    c.beginPath();
    c.moveTo(r.x - 20, r.y + 10);
    c.lineTo(r.x - 12, r.y - 14);
    c.lineTo(r.x + 8, r.y - 18);
    c.lineTo(r.x + 20, r.y + 6);
    c.lineTo(r.x + 10, r.y + 14);
    c.lineTo(r.x - 10, r.y + 14);
    c.closePath();
    c.fill();
    c.fillStyle = '#a9a9b0';
    c.beginPath();
    c.moveTo(r.x - 12, r.y - 14);
    c.lineTo(r.x + 8, r.y - 18);
    c.lineTo(r.x + 2, r.y - 2);
    c.lineTo(r.x - 10, r.y - 2);
    c.closePath();
    c.fill();
    if (r.amount <= 0) {
      c.fillStyle = '#7c7c84';
      c.beginPath();
      c.ellipse(r.x, r.y + 10, 16, 6, 0, 0, Math.PI * 2);
      c.fill();
    }
  }

  function drawBush(c, r, t) {
    const sway = Math.sin(t * 1.1 + r.sway) * 2;
    c.fillStyle = '#2f6b2a';
    c.beginPath();
    c.arc(r.x - 10 + sway, r.y + 4, 13, 0, Math.PI * 2);
    c.arc(r.x + 10 + sway, r.y + 4, 13, 0, Math.PI * 2);
    c.arc(r.x + sway, r.y - 6, 15, 0, Math.PI * 2);
    c.fill();
    if (r.amount > 0) {
      c.fillStyle = '#e5484d';
      const spots = [[-8, -2], [6, -8], [10, 4], [-2, 6]];
      for (const [dx, dy] of spots) {
        c.beginPath();
        c.arc(r.x + dx + sway, r.y + dy, 3.4, 0, Math.PI * 2);
        c.fill();
      }
    }
  }

  function drawCampfire(c, s, t) {
    const flick = Math.sin(t * 9 + s.x) * 0.5 + Math.sin(t * 13.7 + s.y) * 0.5;
    c.fillStyle = '#8d8d94';
    for (let i = 0; i < 7; i += 1) {
      const a = (i / 7) * Math.PI * 2;
      c.beginPath();
      c.arc(s.x + Math.cos(a) * 20, s.y + Math.sin(a) * 12, 6, 0, Math.PI * 2);
      c.fill();
    }
    c.strokeStyle = '#6b4a2f';
    c.lineWidth = 5;
    c.beginPath();
    c.moveTo(s.x - 14, s.y + 6);
    c.lineTo(s.x + 14, s.y - 4);
    c.moveTo(s.x + 14, s.y + 6);
    c.lineTo(s.x - 14, s.y - 4);
    c.stroke();
    const h = 26 + flick * 5;
    c.fillStyle = '#ff7a1a';
    c.beginPath();
    c.moveTo(s.x - 11, s.y + 4);
    c.quadraticCurveTo(s.x - 8, s.y - h, s.x, s.y - h - 8);
    c.quadraticCurveTo(s.x + 8, s.y - h, s.x + 11, s.y + 4);
    c.closePath();
    c.fill();
    c.fillStyle = '#ffd166';
    c.beginPath();
    c.moveTo(s.x - 6, s.y + 4);
    c.quadraticCurveTo(s.x - 4, s.y - h * 0.55, s.x, s.y - h * 0.7);
    c.quadraticCurveTo(s.x + 4, s.y - h * 0.55, s.x + 6, s.y + 4);
    c.closePath();
    c.fill();
  }

  function drawTorch(c, s, t) {
    const flick = Math.sin(t * 11 + s.x) * 2;
    c.strokeStyle = '#6b4a2f';
    c.lineWidth = 5;
    c.beginPath();
    c.moveTo(s.x, s.y + 12);
    c.lineTo(s.x, s.y - 12);
    c.stroke();
    c.fillStyle = '#ff7a1a';
    c.beginPath();
    c.ellipse(s.x, s.y - 18 + flick * 0.4, 6, 10 + flick, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#ffd166';
    c.beginPath();
    c.ellipse(s.x, s.y - 16, 3, 6, 0, 0, Math.PI * 2);
    c.fill();
  }

  function drawWall(c, s) {
    c.fillStyle = '#7a5230';
    c.fillRect(s.x - 22, s.y - 20, 44, 34);
    c.fillStyle = '#8d6538';
    c.fillRect(s.x - 22, s.y - 20, 44, 10);
    c.fillRect(s.x - 22, s.y - 2, 44, 10);
    c.fillStyle = '#5e3d20';
    c.fillRect(s.x - 24, s.y - 22, 6, 40);
    c.fillRect(s.x + 18, s.y - 22, 6, 40);
    if (s.hp < 25) {
      c.strokeStyle = 'rgba(30, 18, 8, 0.8)';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(s.x - 10, s.y - 18);
      c.lineTo(s.x + 2, s.y + 2);
      c.lineTo(s.x - 6, s.y + 12);
      c.stroke();
    }
  }

  function drawWolf(c, w, t, night) {
    const run = Math.sin(t * 10 + w.x * 0.1) * 4;
    const hurt = w.hurtTimer > 0;
    // Wolves read at a glance: drawn a quarter larger than life.
    c.save();
    c.translate(w.x, w.y);
    c.scale(1.25, 1.25);
    c.translate(-w.x, -w.y);
    c.fillStyle = 'rgba(0, 0, 0, 0.25)';
    c.beginPath();
    c.ellipse(w.x, w.y + 12, 20, 7, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = hurt ? '#e8e8e8' : '#6b7280';
    c.beginPath();
    c.ellipse(w.x, w.y, 22, 13, 0, 0, Math.PI * 2);
    c.fill();
    // Tail, head, ears.
    c.strokeStyle = hurt ? '#e8e8e8' : '#5b6470';
    c.lineWidth = 6;
    c.beginPath();
    c.moveTo(w.x - 20, w.y - 4);
    c.quadraticCurveTo(w.x - 32, w.y - 10 + run, w.x - 28, w.y - 16 + run);
    c.stroke();
    const fx = w.x + 22;
    c.fillStyle = hurt ? '#e8e8e8' : '#7d8794';
    c.beginPath();
    c.arc(fx, w.y - 4, 11, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.moveTo(fx - 6, w.y - 12);
    c.lineTo(fx - 9, w.y - 22);
    c.lineTo(fx - 1, w.y - 14);
    c.moveTo(fx + 6, w.y - 12);
    c.lineTo(fx + 9, w.y - 22);
    c.lineTo(fx + 1, w.y - 14);
    c.fill();
    // Eyes: red coals at night.
    c.fillStyle = night ? '#ff3b30' : '#1f2937';
    c.beginPath();
    c.arc(fx + 5, w.y - 6, 2.2, 0, Math.PI * 2);
    c.fill();
    // Legs.
    c.strokeStyle = hurt ? '#e8e8e8' : '#5b6470';
    c.lineWidth = 4;
    for (const lx of [-12, -4, 5, 12]) {
      c.beginPath();
      c.moveTo(w.x + lx, w.y + 8);
      c.lineTo(w.x + lx + (lx < 0 ? -run * 0.5 : run * 0.5), w.y + 15);
      c.stroke();
    }
    if (w.hp < 50) {
      c.fillStyle = 'rgba(0,0,0,0.5)';
      c.fillRect(w.x - 18, w.y - 30, 36, 5);
      c.fillStyle = '#ff6b6b';
      c.fillRect(w.x - 18, w.y - 30, 36 * (w.hp / 50), 5);
    }
    c.restore();
  }

  function drawPlayer(c, p, t, swinging) {
    const bob = p.moving ? Math.sin(t * 11) * 2 : Math.sin(t * 2) * 1;
    const hurt = p.hurtTimer > 0;
    // A soft ring marks the player on the ground, so they read at a glance.
    c.strokeStyle = 'rgba(255, 255, 255, 0.4)';
    c.lineWidth = 2;
    c.beginPath();
    c.ellipse(p.x, p.y + 15, 22, 8, 0, 0, Math.PI * 2);
    c.stroke();
    // The hero reads at a glance: drawn half as large again as life.
    c.save();
    c.translate(p.x, p.y);
    c.scale(1.5, 1.5);
    c.translate(-p.x, -p.y);
    c.fillStyle = 'rgba(0, 0, 0, 0.28)';
    c.beginPath();
    c.ellipse(p.x, p.y + 15, 15, 5.5, 0, 0, Math.PI * 2);
    c.fill();
    // Cloak.
    c.fillStyle = hurt ? '#e8b4b4' : '#2e8b8b';
    c.beginPath();
    c.moveTo(p.x - 13, p.y + 14);
    c.quadraticCurveTo(p.x - 16, p.y - 6 + bob, p.x, p.y - 12 + bob);
    c.quadraticCurveTo(p.x + 16, p.y - 6 + bob, p.x + 13, p.y + 14);
    c.closePath();
    c.fill();
    // Amber trim and satchel.
    c.strokeStyle = '#e8a13c';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(p.x - 13, p.y + 12);
    c.quadraticCurveTo(p.x, p.y + 16, p.x + 13, p.y + 12);
    c.stroke();
    c.fillStyle = '#8a6b46';
    c.fillRect(p.x + (p.facing > 0 ? 6 : -13), p.y + 2, 7, 9);
    // Hood and face.
    c.fillStyle = hurt ? '#e8b4b4' : '#26707a';
    c.beginPath();
    c.arc(p.x, p.y - 14 + bob, 10, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#f2c89b';
    c.beginPath();
    c.arc(p.x + p.facing * 3, p.y - 13 + bob, 5.5, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#1f2937';
    c.beginPath();
    c.arc(p.x + p.facing * 5, p.y - 14 + bob, 1.4, 0, Math.PI * 2);
    c.fill();
    // Hatchet while swinging.
    if (swinging) {
      const a = p.swingAngle + Math.sin((PLAYER.swingCooldown - p.swingTimer) / PLAYER.swingCooldown * Math.PI) * 0.9;
      const hx = p.x + Math.cos(a) * 26;
      const hy = p.y - 4 + Math.sin(a) * 26;
      c.strokeStyle = '#6b4a2f';
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(p.x + p.facing * 8, p.y);
      c.lineTo(hx, hy);
      c.stroke();
      c.fillStyle = '#c8ccd4';
      c.beginPath();
      c.arc(hx, hy, 7, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = 'rgba(255, 255, 255, 0.75)';
      c.lineWidth = 3;
      c.beginPath();
      c.arc(p.x, p.y - 4, 34, a - 0.9, a + 0.9);
      c.stroke();
    }
    // Gather progress ring.
    if (p.gatherTarget && p.gatherProgress > 0) {
      c.strokeStyle = 'rgba(0,0,0,0.45)';
      c.lineWidth = 5;
      c.beginPath();
      c.arc(p.x, p.y - 34, 13, 0, Math.PI * 2);
      c.stroke();
      c.strokeStyle = '#b7f5c9';
      c.lineWidth = 4;
      c.beginPath();
      c.arc(p.x, p.y - 34, 13, -Math.PI / 2, -Math.PI / 2 + p.gatherProgress * Math.PI * 2);
      c.stroke();
      c.fillStyle = '#fff';
      c.font = 'bold 11px system-ui, sans-serif';
      c.textAlign = 'center';
      c.fillText('E', p.x, p.y - 30);
    }
    c.restore();
  }

  function bar(c, x, y, w, h, frac, fill, label, text) {
    c.fillStyle = 'rgba(10, 14, 10, 0.62)';
    c.beginPath();
    c.roundRect(x, y, w, h, 6);
    c.fill();
    c.fillStyle = fill;
    c.beginPath();
    c.roundRect(x + 2, y + 2, Math.max(0, (w - 4) * Math.min(1, Math.max(0, frac))), h - 4, 4);
    c.fill();
    c.fillStyle = '#fff';
    c.font = 'bold 12px system-ui, sans-serif';
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillText(label, x + 8, y + h / 2 + 0.5);
    c.textAlign = 'right';
    c.fillText(text, x + w - 8, y + h / 2 + 0.5);
  }

  function invIcon(c, kind, x, y) {
    if (kind === 'wood') {
      c.fillStyle = '#8a6b46';
      c.fillRect(x + 5, y + 8, 20, 7);
      c.fillStyle = '#6b4a2f';
      c.fillRect(x + 5, y + 15, 20, 7);
      c.fillStyle = '#c9a06a';
      c.beginPath();
      c.arc(x + 25, y + 11.5, 3.5, 0, Math.PI * 2);
      c.arc(x + 25, y + 18.5, 3.5, 0, Math.PI * 2);
      c.fill();
    } else if (kind === 'stone') {
      c.fillStyle = '#9a9aa2';
      c.beginPath();
      c.moveTo(x + 8, y + 24);
      c.lineTo(x + 12, y + 10);
      c.lineTo(x + 22, y + 8);
      c.lineTo(x + 26, y + 20);
      c.closePath();
      c.fill();
    } else if (kind === 'berry') {
      c.fillStyle = '#e5484d';
      for (const [dx, dy] of [[-5, 2], [5, 2], [0, -5]]) {
        c.beginPath();
        c.arc(x + 15 + dx, y + 16 + dy, 4.5, 0, Math.PI * 2);
        c.fill();
      }
      c.strokeStyle = '#3f7d33';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(x + 15, y + 10);
      c.lineTo(x + 15, y + 5);
      c.stroke();
    } else if (kind === 'meat') {
      c.fillStyle = '#e07a7a';
      c.beginPath();
      c.ellipse(x + 15, y + 16, 10, 7, -0.4, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#f5f5f5';
      c.beginPath();
      c.arc(x + 23, y + 9, 3, 0, Math.PI * 2);
      c.fill();
    } else if (kind === 'cooked') {
      c.fillStyle = '#b5651d';
      c.beginPath();
      c.ellipse(x + 15, y + 16, 10, 7, -0.4, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#ff9f43';
      c.beginPath();
      c.ellipse(x + 15, y + 14, 7, 4, -0.4, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#f5f5f5';
      c.beginPath();
      c.arc(x + 23, y + 9, 3, 0, Math.PI * 2);
      c.fill();
    }
  }

  function drawHud(state, ui) {
    const p = state.player;
    const t = state.time;
    // Top-left: health and hunger.
    bar(g, 18, 16, 250, 24, p.hp / 100, p.hp < 30 ? '#ff5252' : '#e5484d', '♥ HEALTH', `${Math.ceil(p.hp)}`);
    bar(g, 18, 46, 250, 24, p.hunger / 100, '#ff9f43', '◆ HUNGER', `${Math.ceil(p.hunger)}`);
    // Objective under the bars.
    g.fillStyle = 'rgba(10, 14, 10, 0.62)';
    g.beginPath();
    g.roundRect(18, 78, 250, 26, 6);
    g.fill();
    g.fillStyle = '#ffe9b0';
    g.font = '13px system-ui, sans-serif';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    const objective = state.phase === 'night'
      ? 'Night: stay by the fire — wolves hunt'
      : state.phase === 'dusk'
        ? 'Dusk: finish gathering, light a fire'
        : 'Gather wood, stone and berries';
    g.fillText(objective, 28, 91.5);
    // Top-centre: day dial.
    const cx = VIEW_W / 2;
    g.fillStyle = 'rgba(10, 14, 10, 0.62)';
    g.beginPath();
    g.roundRect(cx - 110, 16, 220, 54, 8);
    g.fill();
    g.fillStyle = '#fff';
    g.font = 'bold 17px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText(`Day ${state.day}  ·  ${clockLabel(t)}`, cx, 36);
    g.font = '13px system-ui, sans-serif';
    g.fillStyle = '#cfe8ff';
    const phaseName = state.phase === 'dawn' ? 'Dawn' : state.phase === 'day' ? 'Daytime' : state.phase === 'dusk' ? 'Dusk' : 'Night';
    g.fillText(phaseName, cx, 58);
    // Sun by day, moon by night, at the dial's left edge.
    const dayT = t % 150;
    const isNight = state.phase === 'night';
    const ix = cx - 92;
    const iy = 43;
    if (isNight) {
      g.fillStyle = '#f5f3ce';
      g.beginPath();
      g.arc(ix, iy, 10, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(10, 14, 10, 0.62)';
      g.beginPath();
      g.arc(ix + 4, iy - 3, 9, 0, Math.PI * 2);
      g.fill();
    } else {
      g.fillStyle = '#ffd166';
      g.beginPath();
      g.arc(ix, iy, 9, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#ffd166';
      g.lineWidth = 2;
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * Math.PI * 2;
        g.beginPath();
        g.moveTo(ix + Math.cos(a) * 12, iy + Math.sin(a) * 12);
        g.lineTo(ix + Math.cos(a) * 16, iy + Math.sin(a) * 16);
        g.stroke();
      }
    }
    void dayT;
    // Top-right: score and wolves.
    g.fillStyle = 'rgba(10, 14, 10, 0.62)';
    g.beginPath();
    g.roundRect(VIEW_W - 218, 16, 200, 54, 8);
    g.fill();
    g.fillStyle = '#ffd166';
    g.font = 'bold 17px system-ui, sans-serif';
    g.textAlign = 'right';
    g.fillText(`Score ${state.score}`, VIEW_W - 30, 36);
    g.fillStyle = '#fff';
    g.font = '13px system-ui, sans-serif';
    g.fillText(state.phase === 'night' ? `Wolves out: ${state.wolves.length}` : `Best ${ui.best}`, VIEW_W - 30, 58);
    // Bottom: inventory bar.
    const slots = [
      ['wood', 'Wood'],
      ['stone', 'Stone'],
      ['berry', 'Berry'],
      ['meat', 'Raw meat'],
      ['cooked', 'Roast'],
    ];
    const bw = 62;
    const gap = 8;
    const totalW = slots.length * bw + (slots.length - 1) * gap;
    let bx = (VIEW_W - totalW) / 2;
    const by = VIEW_H - 66;
    for (const [kind, label] of slots) {
      g.fillStyle = 'rgba(10, 14, 10, 0.68)';
      g.beginPath();
      g.roundRect(bx, by, bw, 52, 8);
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.25)';
      g.lineWidth = 1;
      g.stroke();
      invIcon(g, kind, bx + 16, by + 2);
      g.fillStyle = '#fff';
      g.font = 'bold 14px system-ui, sans-serif';
      g.textAlign = 'center';
      g.fillText(String(p.inv[kind] ?? 0), bx + bw / 2, by + 44);
      g.fillStyle = '#cfe8ff';
      g.font = '10px system-ui, sans-serif';
      g.fillText(label, bx + bw / 2, by + 14);
      bx += bw + gap;
    }
    // Recipe bar above the inventory.
    const rw = 250;
    let rx = (VIEW_W - (RECIPE_ORDER.length * rw + 2 * 10)) / 2;
    const ry = VIEW_H - 108;
    for (const kind of RECIPE_ORDER) {
      const r = RECIPES[kind];
      const afford = (() => {
        for (const k of Object.keys(r.cost)) if ((p.inv[k] ?? 0) < r.cost[k]) return false;
        return true;
      })();
      const selected = ui.blueprint === kind;
      g.fillStyle = selected ? 'rgba(232, 161, 60, 0.9)' : 'rgba(10, 14, 10, 0.68)';
      g.beginPath();
      g.roundRect(rx, ry, rw, 32, 8);
      g.fill();
      g.fillStyle = selected ? '#1f2937' : '#fff';
      g.font = 'bold 13px system-ui, sans-serif';
      g.textAlign = 'left';
      const costText = Object.entries(r.cost).map(([k, n]) => `${n} ${k}`).join(' + ');
      g.fillText(`[${r.key}] ${r.name} — ${costText}`, rx + 10, ry + 16.5);
      if (!afford) {
        g.fillStyle = selected ? 'rgba(31,41,55,0.55)' : 'rgba(255,255,255,0.4)';
        g.fillText('✕', rx + rw - 20, ry + 16.5);
      }
      rx += rw + 10;
    }
    // Hint line, sized to its text so it never runs under the inventory.
    const nearFire = state.structures.some((s) => s.kind === 'campfire' && Math.hypot(p.x - s.x, p.y - s.y) < 190);
    const hint = ui.blueprint
      ? `Click to place ${RECIPES[ui.blueprint].name} — Esc to cancel`
      : nearFire && (p.inv.meat ?? 0) > 0
        ? 'F cook meat · Q eat berry · E gather · Space swing · 1/2/3 build'
        : 'WASD move · E gather · Space swing · Q eat · 1/2/3 build · M mute';
    g.font = '12px system-ui, sans-serif';
    const hintW = Math.min(g.measureText(hint).width + 24, 440);
    g.fillStyle = 'rgba(10, 14, 10, 0.55)';
    g.beginPath();
    g.roundRect(18, VIEW_H - 34, hintW, 22, 6);
    g.fill();
    g.fillStyle = '#e8f5e0';
    g.textAlign = 'left';
    g.fillText(hint, 28, VIEW_H - 22.5);
    // Banner and toast.
    if (state.bannerTimer > 0 && state.banner) {
      const a = Math.min(1, state.bannerTimer);
      g.globalAlpha = a;
      g.fillStyle = 'rgba(10, 14, 10, 0.6)';
      const w = g.measureText(state.banner).width + 48;
      g.beginPath();
      g.roundRect((VIEW_W - w) / 2 - 40, 118, w + 80, 44, 10);
      g.fill();
      g.fillStyle = '#ffe9b0';
      g.font = 'bold 22px system-ui, sans-serif';
      g.textAlign = 'center';
      g.fillText(state.banner, VIEW_W / 2, 147);
      g.globalAlpha = 1;
    }
    if (state.toastTimer > 0 && state.toast) {
      g.globalAlpha = Math.min(1, state.toastTimer);
      g.fillStyle = 'rgba(10, 14, 10, 0.7)';
      g.font = '15px system-ui, sans-serif';
      const w = g.measureText(state.toast).width + 32;
      g.beginPath();
      g.roundRect((VIEW_W - w) / 2, VIEW_H - 150, w, 30, 8);
      g.fill();
      g.fillStyle = '#fff';
      g.textAlign = 'center';
      g.fillText(state.toast, VIEW_W / 2, VIEW_H - 134.5);
      g.globalAlpha = 1;
    }
  }

  function drawNight(state, cam) {
    const d = darknessAt(state.time);
    if (d <= 0.01) return;
    dg.clearRect(0, 0, VIEW_W, VIEW_H);
    dg.globalCompositeOperation = 'source-over';
    dg.fillStyle = `rgba(5, 8, 28, ${d})`;
    dg.fillRect(0, 0, VIEW_W, VIEW_H);
    dg.globalCompositeOperation = 'destination-out';
    const hole = (wx, wy, r) => {
      const sx = wx - cam.x;
      const sy = wy - cam.y;
      const grad = dg.createRadialGradient(sx, sy, r * 0.15, sx, sy, r);
      grad.addColorStop(0, 'rgba(0,0,0,1)');
      grad.addColorStop(0.75, 'rgba(0,0,0,0.75)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      dg.fillStyle = grad;
      dg.beginPath();
      dg.arc(sx, sy, r, 0, Math.PI * 2);
      dg.fill();
    };
    hole(state.player.x, state.player.y, 185);
    for (const s of state.structures) {
      if (s.kind === 'campfire') hole(s.x, s.y, 265 + Math.sin(state.time * 9 + s.x) * 12);
      if (s.kind === 'torch') hole(s.x, s.y, 150);
    }
    g.drawImage(dark, 0, 0);
    // Warm fire glow on top of the dark.
    g.globalCompositeOperation = 'lighter';
    for (const s of state.structures) {
      if (s.kind !== 'campfire') continue;
      const sx = s.x - cam.x;
      const sy = s.y - cam.y;
      const r = 190 + Math.sin(state.time * 9 + s.x) * 10;
      const grad = g.createRadialGradient(sx, sy, 10, sx, sy, r);
      grad.addColorStop(0, 'rgba(255, 150, 40, 0.20)');
      grad.addColorStop(1, 'rgba(255, 150, 40, 0)');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(sx, sy, r, 0, Math.PI * 2);
      g.fill();
    }
    g.globalCompositeOperation = 'source-over';
  }

  function drawRain(state) {
    if (state.rain < 0.05) return;
    g.strokeStyle = `rgba(180, 200, 235, ${0.35 * state.rain})`;
    g.lineWidth = 1.5;
    for (let i = 0; i < 60; i += 1) {
      const x = ((i * 173 + state.time * 420) % (VIEW_W + 40)) - 20;
      const y = ((i * 311 + state.time * 700) % (VIEW_H + 40)) - 20;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x - 5, y + 16);
      g.stroke();
    }
  }

  function drawGhost(state, ui, cam) {
    if (!ui.blueprint) return;
    const m = ui.mouseWorld;
    if (!m) return;
    const ok = placementOk(state, ui.blueprint, m.x, m.y);
    const r = RECIPES[ui.blueprint];
    g.globalAlpha = 0.75;
    if (ui.blueprint === 'campfire') {
      g.strokeStyle = ok ? '#7dff9b' : '#ff6b6b';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(m.x - cam.x, m.y - cam.y, r.radius, 0, Math.PI * 2);
      g.stroke();
      drawCampfire(g, { x: m.x - cam.x, y: m.y - cam.y }, state.time);
    } else if (ui.blueprint === 'torch') {
      g.strokeStyle = ok ? '#7dff9b' : '#ff6b6b';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(m.x - cam.x, m.y - cam.y, r.radius, 0, Math.PI * 2);
      g.stroke();
      drawTorch(g, { x: m.x - cam.x, y: m.y - cam.y }, state.time);
    } else {
      g.strokeStyle = ok ? '#7dff9b' : '#ff6b6b';
      g.lineWidth = 2;
      g.strokeRect(m.x - cam.x - 22, m.y - cam.y - 20, 44, 34);
      drawWall(g, { x: m.x - cam.x, y: m.y - cam.y, hp: 40 });
    }
    g.globalAlpha = 1;
  }

  function drawWorld(state, ui) {
    if (groundFor !== state) buildGround(state);
    const cam = cameraFor(state);
    const t = state.time;
    g.drawImage(ground, -cam.x, -cam.y);
    // Pond.
    const pond = state.pond;
    g.fillStyle = '#4a90c2';
    g.beginPath();
    g.ellipse(pond.x - cam.x, pond.y - cam.y, pond.r, pond.r * 0.72, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#6db3e0';
    g.beginPath();
    g.ellipse(pond.x - cam.x - pond.r * 0.2, pond.y - cam.y - pond.r * 0.15, pond.r * 0.55, pond.r * 0.38, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(pond.x - cam.x, pond.y - cam.y, pond.r * 0.8, pond.r * 0.55, 0, Math.PI * 0.15, Math.PI * 0.5);
    g.stroke();
    // Clouds drift above the world.
    for (const cl of state.clouds) {
      g.fillStyle = 'rgba(255, 255, 255, 0.5)';
      g.beginPath();
      g.ellipse(cl.x - cam.x, cl.y - cam.y, 70 * cl.s, 22 * cl.s, 0, 0, Math.PI * 2);
      g.ellipse(cl.x - cam.x + 40 * cl.s, cl.y - cam.y + 6, 50 * cl.s, 18 * cl.s, 0, 0, Math.PI * 2);
      g.fill();
    }
    // Entities, painter-sorted by feet.
    const drawables = [];
    for (const r of state.resources) drawables.push({ y: r.y, fn: (c) => (r.kind === 'tree' ? drawTree(c, r, t) : r.kind === 'rock' ? drawRock(c, r) : drawBush(c, r, t)) });
    for (const s of state.structures) drawables.push({ y: s.y, fn: (c) => (s.kind === 'campfire' ? drawCampfire(c, s, t) : s.kind === 'torch' ? drawTorch(c, s, t) : drawWall(c, s)) });
    for (const w of state.wolves) drawables.push({ y: w.y, fn: (c) => drawWolf(c, w, t, state.phase === 'night') });
    drawables.push({ y: state.player.y, fn: (c) => drawPlayer(c, state.player, t, state.player.swingTimer > 0) });
    drawables.sort((a, b) => a.y - b.y);
    g.save();
    g.translate(-cam.x, -cam.y);
    for (const d of drawables) d.fn(g);
    // Particles and floating words.
    for (const pt of state.particles) {
      g.globalAlpha = Math.max(0, pt.ttl / 0.7);
      g.fillStyle = pt.color;
      g.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
    }
    g.globalAlpha = 1;
    g.font = 'bold 14px system-ui, sans-serif';
    g.textAlign = 'center';
    for (const f of state.floats) {
      g.globalAlpha = Math.min(1, f.ttl);
      g.fillStyle = f.color;
      g.fillText(f.text, f.x, f.y);
    }
    g.globalAlpha = 1;
    g.restore();
    drawGhost(state, ui, cam);
    drawNight(state, cam);
    drawRain(state);
    // Hurt vignette.
    const p = state.player;
    if (p.hurtTimer > 0 || p.hp < 30) {
      const a = p.hurtTimer > 0 ? 0.35 : 0.12 + Math.sin(t * 5) * 0.05;
      const grad = g.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.35, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.75);
      grad.addColorStop(0, 'rgba(255, 0, 0, 0)');
      grad.addColorStop(1, `rgba(255, 30, 30, ${a})`);
      g.fillStyle = grad;
      g.fillRect(0, 0, VIEW_W, VIEW_H);
    }
  }

  function overlay(title, lines, foot, accent) {
    g.fillStyle = 'rgba(8, 12, 20, 0.72)';
    g.fillRect(0, 0, VIEW_W, VIEW_H);
    g.textAlign = 'center';
    g.fillStyle = accent;
    g.font = 'bold 64px Georgia, serif';
    g.fillText(title, VIEW_W / 2, 240);
    g.fillStyle = '#fff';
    g.font = '20px system-ui, sans-serif';
    let y = 300;
    for (const line of lines) {
      g.fillText(line, VIEW_W / 2, y);
      y += 32;
    }
    g.fillStyle = '#ffd166';
    g.font = 'bold 18px system-ui, sans-serif';
    g.fillText(foot, VIEW_W / 2, y + 30);
  }

  return {
    draw(state, screen, ui) {
      g.clearRect(0, 0, VIEW_W, VIEW_H);
      if (screen === SCREEN_TITLE) {
        drawWorld(state, { ...ui, blueprint: null });
        overlay(
          'EMBERWILD',
          [
            'A small survival game: gather by day, build a fire,',
            'and live through the night while the wolves hunt.',
            '',
            'WASD move  ·  E gather  ·  Space swing hatchet',
            'Q eat berry  ·  F cook by the fire  ·  1 / 2 / 3 build',
            'Click to place a building  ·  M mute  ·  P pause',
          ],
          ui.best > 0 ? `Best score ${ui.best} — press Enter or click to play` : 'Press Enter or click to play',
          '#ffd166',
        );
        return;
      }
      drawWorld(state, ui);
      drawHud(state, ui);
      if (screen === SCREEN_PAUSED) {
        overlay('PAUSED', ['The night waits for no one.'], 'Press P or Enter to keep playing', '#cfe8ff');
      } else if (screen === SCREEN_OVER) {
        const s = state.stats;
        overlay(
          'THE NIGHT TOOK YOU',
          [
            `You survived ${state.day - 1} night${state.day - 1 === 1 ? '' : 's'}  ·  Score ${state.score}  ·  Best ${Math.max(ui.best, state.score)}`,
            `Gathered ${s.gathered}  ·  Built ${s.built}  ·  Wolves slain ${s.slain}  ·  Meals cooked ${s.cooked}`,
            '',
            'Tip: a campfire before dusk, a wall behind it,',
            'and roast meat in your pack carry you through.',
          ],
          'Press Enter to try again',
          '#ff6b6b',
        );
      }
    },
  };
}
