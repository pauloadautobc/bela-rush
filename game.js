/* 🏍️ Moto Rush Kids — Single-file vanilla JS arcade game
   Top-down, mobile-first, touch controls, procedural obstacles. */

(() => {
'use strict';

// ============================================================
// CONFIG
// ============================================================
const LANES = 3;
const WORLDS = [
  { name: 'Cidade',  road: '#3a3a4a', stripe: '#ffd24a', side: '#2a4a2a', accent: '#5a5a7a' },
  { name: 'Deserto', road: '#8a6a3a', stripe: '#ffffff', side: '#d4a85a', accent: '#a07840' },
  { name: 'Neve',    road: '#6a7a8a', stripe: '#ffffff', side: '#e0eaf0', accent: '#a0b0c0' },
  { name: 'Lava',    road: '#3a1a1a', stripe: '#ff6a2a', side: '#6a2a1a', accent: '#ff4a1a' },
  { name: 'Espaço',  road: '#1a1a3a', stripe: '#a06aff', side: '#0a0a2a', accent: '#6a4aff' },
];
const LEVELS_PER_WORLD = 10;
const TOTAL_LEVELS = WORLDS.length * LEVELS_PER_WORLD;

const BIKES = [
  { id: 'classic', name: 'Clássica', color: '#ff4a4a',  cost: 0   },
  { id: 'pink',    name: 'Rosa',     color: '#ff6bd6',  cost: 50  },
  { id: 'neon',    name: 'Neon',     color: '#4aff8a',  cost: 150 },
  { id: 'rocket',  name: 'Foguete',  color: '#ffa84a',  cost: 300 },
  { id: 'unicorn', name: 'Unicórnio',color: '#c06aff',  cost: 600 },
];

// ============================================================
// SAVE SYSTEM
// ============================================================
const SAVE_KEY = 'motorush_save_v1';
const defaultSave = {
  coins: 0,
  best: 0,
  level: 0,                  // index 0..49
  bikes: ['classic'],
  bike: 'classic',
  sound: true,
};
function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return { ...defaultSave };
    return { ...defaultSave, ...JSON.parse(raw) };
  } catch { return { ...defaultSave }; }
}
function saveSave() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch {}
}
let save = loadSave();

// ============================================================
// AUDIO (WebAudio generated — no asset files needed)
// ============================================================
let actx = null;
function audio() {
  if (!actx) {
    try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch {}
  }
  return actx;
}
function beep(freq, dur, type = 'square', vol = 0.15) {
  if (!save.sound) return;
  const a = audio(); if (!a) return;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, a.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
  o.connect(g); g.connect(a.destination);
  o.start(); o.stop(a.currentTime + dur);
}
const sfx = {
  coin:    () => { beep(880, 0.08, 'square', 0.12); setTimeout(() => beep(1320, 0.08, 'square', 0.12), 60); },
  crash:   () => { beep(120, 0.25, 'sawtooth', 0.25); setTimeout(() => beep(80, 0.3, 'sawtooth', 0.2), 80); },
  jump:    () => { beep(440, 0.08, 'sine', 0.12); setTimeout(() => beep(660, 0.1, 'sine', 0.12), 50); },
  victory: () => { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => beep(f, 0.15, 'square', 0.15), i * 100)); },
  gameover:() => { [400, 320, 240, 160].forEach((f, i) => setTimeout(() => beep(f, 0.2, 'sawtooth', 0.18), i * 130)); },
  click:   () => { beep(660, 0.04, 'square', 0.08); },
};

// ============================================================
// CANVAS
// ============================================================
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let W = 0, H = 0, DPR = 1;

function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  // Vertical aspect: target 9:16-ish
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const targetRatio = 9 / 16;
  let cw = vw, ch = vh;
  if (vw / vh > targetRatio) {
    cw = Math.floor(vh * targetRatio);
  }
  W = cw; H = ch;
  canvas.style.width = cw + 'px';
  canvas.style.height = ch + 'px';
  canvas.width = Math.floor(cw * DPR);
  canvas.height = Math.floor(ch * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', resize);
resize();

// ============================================================
// GAME STATE
// ============================================================
const STATE = { MENU: 0, PLAYING: 1, PAUSED: 2, VICTORY: 3, GAMEOVER: 4, GARAGE: 5 };
let state = STATE.MENU;

const game = {
  lane: 1,             // 0..LANES-1
  targetLane: 1,
  laneShift: 0,        // smooth lerp 0..1 to target
  jumping: false,
  jumpT: 0,
  speed: 0,
  baseSpeed: 0,
  distance: 0,
  goal: 0,
  lives: 3,
  coins: 0,
  score: 0,
  obstacles: [],       // {lane, y, type, w, h}
  coinsArr: [],        // {lane, y}
  particles: [],       // {x,y,vx,vy,life,color,size}
  invuln: 0,
  spawnTimer: 0,
  coinTimer: 0,
  stripeOffset: 0,
  level: 0,
  worldIdx: 0,
  flashing: 0,
};

function levelConfig(levelIdx) {
  const world = Math.floor(levelIdx / LEVELS_PER_WORLD);
  const stage = levelIdx % LEVELS_PER_WORLD;
  const baseSpeed = 220 + world * 60 + stage * 12;          // px/s
  const maxSpeed  = baseSpeed + 120;
  const spawnRate = Math.max(0.45, 1.1 - stage * 0.05 - world * 0.08);
  const goal      = 2400 + stage * 220 + world * 600;       // distance px
  return { world, stage, baseSpeed, maxSpeed, spawnRate, goal };
}

// ============================================================
// LAYOUT HELPERS
// ============================================================
function roadBounds() {
  const margin = Math.max(20, W * 0.08);
  return { left: margin, right: W - margin, width: W - margin * 2 };
}
function laneX(lane) {
  const r = roadBounds();
  return r.left + r.width * ((lane + 0.5) / LANES);
}
function bikeY() { return H - 140; }

// ============================================================
// SPAWN
// ============================================================
function spawnObstacle() {
  const cfg = levelConfig(game.level);
  const types = ['car', 'cone', 'hole', 'rival'];
  if (cfg.world >= 1) types.push('cone', 'rival');
  if (cfg.world >= 2) types.push('hole');
  const type = types[Math.floor(Math.random() * types.length)];
  const lane = Math.floor(Math.random() * LANES);
  const sizes = {
    car:   { w: 50, h: 80 },
    cone:  { w: 28, h: 38 },
    hole:  { w: 56, h: 28 },
    rival: { w: 40, h: 60 },
  };
  const s = sizes[type];
  if (type === 'rival') {
    // Rival bike overtakes from behind — spawns at bottom moving forward faster
    const last = game.obstacles[game.obstacles.length - 1];
    if (last && last.type === 'rival' && last.y > H - 60 && last.lane === lane) return;
    const rivalSpeed = game.speed * (1.18 + Math.random() * 0.22);
    const palette = ['#4aff8a', '#ff6bd6', '#ffd24a', '#6fe0ff', '#c06aff', '#ffa84a'];
    game.obstacles.push({
      lane, y: H + 90, type, w: s.w, h: s.h,
      vy: rivalSpeed,
      color: palette[Math.floor(Math.random() * palette.length)],
    });
  } else {
    const last = game.obstacles[game.obstacles.length - 1];
    if (last && Math.abs(last.y - (-50)) < 90 && last.lane === lane) return;
    game.obstacles.push({ lane, y: -100, type, w: s.w, h: s.h });
  }
}
function spawnCoin() {
  const lane = Math.floor(Math.random() * LANES);
  // string of coins
  const n = 1 + Math.floor(Math.random() * 4);
  for (let i = 0; i < n; i++) {
    game.coinsArr.push({ lane, y: -40 - i * 36 });
  }
}

// ============================================================
// START / RESET
// ============================================================
function startLevel(levelIdx) {
  game.level = levelIdx;
  game.worldIdx = Math.floor(levelIdx / LEVELS_PER_WORLD);
  const cfg = levelConfig(levelIdx);
  game.lane = 1; game.targetLane = 1; game.laneShift = 0;
  game.jumping = false; game.jumpT = 0;
  game.baseSpeed = cfg.baseSpeed;
  game.speed = cfg.baseSpeed;
  game.distance = 0;
  game.goal = cfg.goal;
  game.lives = 3;
  game.coins = 0;
  game.score = 0;
  game.obstacles = [];
  game.coinsArr = [];
  game.particles = [];
  game.invuln = 0;
  game.spawnTimer = 0.6;
  game.coinTimer = 1.2;
  game.flashing = 0;
  state = STATE.PLAYING;
  showHUD(true);
  hideAllScreens();
  document.getElementById('btn-pause').classList.remove('hidden');
  updateHUD();
}

// ============================================================
// COLLISION
// ============================================================
function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}
function bikeBox() {
  const x = laneX(game.lane + (game.targetLane - game.lane) * game.laneShift) - 22;
  const y = bikeY() - 32;
  return { x, y, w: 44, h: 64 };
}

// ============================================================
// UPDATE
// ============================================================
let lastTime = 0;
function loop(t) {
  const dt = Math.min(0.033, (t - lastTime) / 1000 || 0);
  lastTime = t;
  if (state === STATE.PLAYING) update(dt);
  render();
  requestAnimationFrame(loop);
}

function update(dt) {
  const cfg = levelConfig(game.level);

  // Speed ramp
  game.speed = Math.min(cfg.maxSpeed, game.speed + 8 * dt);

  // Lane lerp
  if (game.laneShift < 1) {
    game.laneShift = Math.min(1, game.laneShift + dt * 7);
    if (game.laneShift >= 1) game.lane = game.targetLane;
  }

  // Jump
  if (game.jumping) {
    game.jumpT += dt;
    if (game.jumpT >= 0.55) { game.jumping = false; game.jumpT = 0; }
  }

  // Distance
  game.distance += game.speed * dt;
  game.score += Math.floor(game.speed * dt * 0.5);
  game.stripeOffset = (game.stripeOffset + game.speed * dt) % 60;

  // Spawn
  game.spawnTimer -= dt;
  if (game.spawnTimer <= 0) {
    spawnObstacle();
    game.spawnTimer = cfg.spawnRate * (0.7 + Math.random() * 0.6);
  }
  game.coinTimer -= dt;
  if (game.coinTimer <= 0) {
    spawnCoin();
    game.coinTimer = 1.5 + Math.random() * 1.5;
  }

  // Move obstacles & coins (rivals have their own forward speed)
  const move = game.speed * dt;
  for (const o of game.obstacles) {
    const rel = game.speed - (o.vy || 0);
    o.y += rel * dt;
  }
  for (const c of game.coinsArr) c.y += move;

  // Collisions
  if (game.invuln > 0) game.invuln -= dt;
  const bb = bikeBox();

  for (const o of game.obstacles) {
    if (o._hit) continue;
    const ox = laneX(o.lane) - o.w / 2;
    const obox = { x: ox, y: o.y - o.h / 2, w: o.w, h: o.h };
    if (rectsOverlap(bb, obox)) {
      // Holes can be jumped over
      if (o.type === 'hole' && game.jumping) continue;
      if (game.invuln <= 0) {
        hitObstacle();
        o._hit = true;
      }
    }
  }

  // Rival vs static obstacles (cars, cones, holes)
  for (const r of game.obstacles) {
    if (r.type !== 'rival' || r._hit) continue;
    const rx = laneX(r.lane);
    const rbox = { x: rx - r.w / 2, y: r.y - r.h / 2, w: r.w, h: r.h };
    for (const o of game.obstacles) {
      if (o === r || o.type === 'rival' || o._hit) continue;
      if (o.lane !== r.lane) continue;
      const ox = laneX(o.lane);
      const obox = { x: ox - o.w / 2, y: o.y - o.h / 2, w: o.w, h: o.h };
      if (rectsOverlap(rbox, obox)) {
        r._hit = true;
        if (o.type === 'cone') o._hit = true;
        sfx.crash();
        spawnParticles(rx, r.y, r.color || '#ffffff', 14);
        spawnParticles(rx, r.y, '#ffaa2a', 6);
        game.score += 15;
        break;
      }
    }
  }

  for (const c of game.coinsArr) {
    if (c._got) continue;
    const cx = laneX(c.lane); const cy = c.y;
    if (Math.abs(cx - (bb.x + bb.w / 2)) < 30 && Math.abs(cy - (bb.y + bb.h / 2)) < 30) {
      c._got = true;
      game.coins++; game.score += 25;
      sfx.coin();
      spawnParticles(cx, cy, '#ffd24a', 8);
      updateHUD();
    }
  }

  // Cleanup (rivals exit top, others exit bottom)
  game.obstacles = game.obstacles.filter(o => o.y < H + 120 && o.y > -160 && !o._hit);
  game.coinsArr = game.coinsArr.filter(c => c.y < H + 40 && !c._got);

  // Particles
  for (const p of game.particles) {
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vy += 400 * dt;
    p.life -= dt;
  }
  game.particles = game.particles.filter(p => p.life > 0);

  // Flash decay
  if (game.flashing > 0) game.flashing -= dt;

  // Win condition
  if (game.distance >= game.goal) {
    winLevel();
  }

  // HUD update (throttled cheaply)
  document.getElementById('progress').style.width = Math.min(100, (game.distance / game.goal) * 100) + '%';
}

function hitObstacle() {
  game.lives--;
  game.invuln = 1.4;
  game.flashing = 0.3;
  sfx.crash();
  if (navigator.vibrate) navigator.vibrate(120);
  const bb = bikeBox();
  spawnParticles(bb.x + bb.w / 2, bb.y + bb.h / 2, '#ff4a4a', 18);
  updateHUD();
  if (game.lives <= 0) {
    gameOver();
  }
}

function spawnParticles(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    game.particles.push({
      x, y,
      vx: (Math.random() - 0.5) * 220,
      vy: (Math.random() - 0.8) * 220,
      life: 0.6 + Math.random() * 0.4,
      color, size: 3 + Math.random() * 3,
    });
  }
}

// ============================================================
// RENDER
// ============================================================
function render() {
  const world = WORLDS[game.worldIdx] || WORLDS[0];

  // Background (sides)
  ctx.fillStyle = world.side;
  ctx.fillRect(0, 0, W, H);

  // Stars for space world
  if (game.worldIdx === 4) {
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 30; i++) {
      const sx = (i * 73 % W);
      const sy = ((i * 131 + game.stripeOffset * 0.3) % H);
      ctx.fillRect(sx, sy, 2, 2);
    }
  }

  // Road
  const r = roadBounds();
  ctx.fillStyle = world.road;
  ctx.fillRect(r.left, 0, r.width, H);

  // Road edges
  ctx.fillStyle = world.accent;
  ctx.fillRect(r.left - 4, 0, 4, H);
  ctx.fillRect(r.right, 0, 4, H);

  // Lane stripes
  ctx.fillStyle = world.stripe;
  for (let i = 1; i < LANES; i++) {
    const x = r.left + r.width * (i / LANES) - 2;
    for (let y = -60 + game.stripeOffset; y < H; y += 60) {
      ctx.fillRect(x, y, 4, 30);
    }
  }

  // Coins
  for (const c of game.coinsArr) {
    if (c._got) continue;
    const cx = laneX(c.lane); const cy = c.y;
    const pulse = 1 + 0.1 * Math.sin(performance.now() / 150 + c.y * 0.05);
    ctx.fillStyle = '#ffd24a';
    ctx.beginPath(); ctx.arc(cx, cy, 11 * pulse, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffea90';
    ctx.beginPath(); ctx.arc(cx - 3, cy - 3, 4, 0, Math.PI * 2); ctx.fill();
  }

  // Obstacles
  for (const o of game.obstacles) {
    if (o.type === 'rival') {
      drawRival(o);
    } else {
      const ox = laneX(o.lane); const oy = o.y;
      drawObstacle(o.type, ox, oy, o.w, o.h);
    }
  }

  // Bike
  drawBike();

  // Particles
  for (const p of game.particles) {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;

  // Damage flash
  if (game.flashing > 0) {
    ctx.fillStyle = `rgba(255,0,0,${game.flashing * 0.4})`;
    ctx.fillRect(0, 0, W, H);
  }
}

function drawObstacle(type, x, y, w, h) {
  ctx.save();
  if (type === 'car') {
    // car body
    ctx.fillStyle = ['#4a8aff', '#ff6bd6', '#6fe0ff', '#ff8a4a'][(x|0) % 4];
    roundRect(x - w/2, y - h/2, w, h, 8, true);
    // windshield
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    roundRect(x - w/2 + 6, y - h/2 + 12, w - 12, 18, 4, true);
    roundRect(x - w/2 + 6, y + h/2 - 28, w - 12, 14, 4, true);
    // wheels
    ctx.fillStyle = '#111';
    ctx.fillRect(x - w/2 - 3, y - 18, 5, 14);
    ctx.fillRect(x + w/2 - 2, y - 18, 5, 14);
    ctx.fillRect(x - w/2 - 3, y + 6, 5, 14);
    ctx.fillRect(x + w/2 - 2, y + 6, 5, 14);
  } else if (type === 'cone') {
    ctx.fillStyle = '#ff6a2a';
    ctx.beginPath();
    ctx.moveTo(x, y - h/2);
    ctx.lineTo(x + w/2, y + h/2);
    ctx.lineTo(x - w/2, y + h/2);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x - w/2 + 4, y, w - 8, 5);
  } else if (type === 'hole') {
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(x, y, w/2, h/2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.restore();
}

function drawRival(o) {
  const x = laneX(o.lane);
  const y = o.y;
  const color = o.color || '#4aff8a';

  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(x, y + 30, 18, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Speed lines behind (below, since moving up)
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    const off = (performance.now() / 40 + i * 12) % 24;
    ctx.beginPath();
    ctx.moveTo(x - 14 + i * 14, y + 32 + off);
    ctx.lineTo(x - 14 + i * 14, y + 44 + off);
    ctx.stroke();
  }

  ctx.save();
  ctx.translate(x, y);

  // Wheels
  ctx.fillStyle = '#111';
  roundRect(-13, -26, 9, 16, 3, true);
  roundRect(  4, -26, 9, 16, 3, true);
  roundRect(-13,  10, 9, 16, 3, true);
  roundRect(  4,  10, 9, 16, 3, true);

  // Body
  ctx.fillStyle = color;
  roundRect(-15, -20, 30, 40, 7, true);

  // Tank highlight
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  roundRect(-11, -15, 7, 26, 3, true);

  // Headlight
  ctx.fillStyle = '#fffbb0';
  roundRect(-7, -26, 14, 5, 2, true);

  // Rider helmet
  ctx.fillStyle = '#222';
  ctx.beginPath(); ctx.arc(0, -4, 8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ff6b9d';
  roundRect(-5, -6, 10, 4, 2, true);

  ctx.restore();
}

function drawBike() {
  const x = laneX(game.lane + (game.targetLane - game.lane) * game.laneShift);
  let y = bikeY();
  let scale = 1;
  let shadowOff = 0;
  if (game.jumping) {
    // parabolic
    const t = game.jumpT / 0.55;
    const up = Math.sin(t * Math.PI) * 40;
    y -= up;
    scale = 1 + Math.sin(t * Math.PI) * 0.15;
    shadowOff = up;
  }
  const blink = game.invuln > 0 && Math.floor(game.invuln * 14) % 2 === 0;
  if (blink) { ctx.globalAlpha = 0.3; }

  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(x, bikeY() + 32, 20 - shadowOff * 0.2, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  const bike = BIKES.find(b => b.id === save.bike) || BIKES[0];
  const color = bike.color;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Wheels
  ctx.fillStyle = '#111';
  roundRect(-14, -28, 10, 18, 3, true);
  roundRect( 4, -28, 10, 18, 3, true);
  roundRect(-14,  10, 10, 18, 3, true);
  roundRect(  4,  10, 10, 18, 3, true);

  // Body
  ctx.fillStyle = color;
  roundRect(-16, -22, 32, 44, 8, true);

  // Tank highlight
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  roundRect(-12, -16, 8, 30, 3, true);

  // Headlight
  ctx.fillStyle = '#fffbb0';
  roundRect(-8, -28, 16, 6, 2, true);

  // Rider helmet
  ctx.fillStyle = '#222';
  ctx.beginPath(); ctx.arc(0, -6, 9, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#6fe0ff';
  roundRect(-6, -8, 12, 5, 2, true);

  // Special bike effects
  if (bike.id === 'neon') {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
    ctx.strokeRect(-16, -22, 32, 44);
    ctx.shadowBlur = 0;
  } else if (bike.id === 'rocket') {
    // flame
    ctx.fillStyle = '#ffaa2a';
    ctx.beginPath();
    ctx.moveTo(-8, 28); ctx.lineTo(0, 40 + Math.random()*6); ctx.lineTo(8, 28);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffea4a';
    ctx.beginPath();
    ctx.moveTo(-4, 28); ctx.lineTo(0, 36); ctx.lineTo(4, 28);
    ctx.closePath(); ctx.fill();
  } else if (bike.id === 'unicorn') {
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(0, -16); ctx.lineTo(-3, -8); ctx.lineTo(3, -8);
    ctx.closePath(); ctx.fill();
  }

  ctx.restore();
  ctx.globalAlpha = 1;
}

function roundRect(x, y, w, h, r, fill) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  if (fill) ctx.fill();
}

// ============================================================
// INPUT — Touch + Mouse
// ============================================================
let touchStart = null;
function onPointerDown(e) {
  if (state !== STATE.PLAYING) return;
  const t = (e.touches && e.touches[0]) || e;
  const rect = canvas.getBoundingClientRect();
  touchStart = { x: t.clientX - rect.left, y: t.clientY - rect.top, time: performance.now(), moved: false };
}
function onPointerMove(e) {
  if (!touchStart || state !== STATE.PLAYING) return;
  const t = (e.touches && e.touches[0]) || e;
  const rect = canvas.getBoundingClientRect();
  const dx = (t.clientX - rect.left) - touchStart.x;
  const dy = (t.clientY - rect.top) - touchStart.y;
  if (Math.abs(dx) > 30 && !touchStart.moved) {
    if (dx > 0) moveLane(1); else moveLane(-1);
    touchStart.moved = true;
  } else if (dy < -40 && !touchStart.moved) {
    doJump();
    touchStart.moved = true;
  }
}
function onPointerUp(e) {
  if (!touchStart || state !== STATE.PLAYING) { touchStart = null; return; }
  if (!touchStart.moved) {
    // Treat as tap: left/right/center-top
    const x = touchStart.x;
    const y = touchStart.y;
    if (y < H * 0.35) doJump();
    else if (x < W / 2) moveLane(-1);
    else moveLane(1);
  }
  touchStart = null;
}
canvas.addEventListener('touchstart', (e) => { e.preventDefault(); onPointerDown(e); }, { passive: false });
canvas.addEventListener('touchmove',  (e) => { e.preventDefault(); onPointerMove(e); }, { passive: false });
canvas.addEventListener('touchend',   (e) => { e.preventDefault(); onPointerUp(e);   }, { passive: false });
canvas.addEventListener('mousedown', onPointerDown);
canvas.addEventListener('mousemove', onPointerMove);
canvas.addEventListener('mouseup',   onPointerUp);

// Keyboard (desktop dev convenience)
window.addEventListener('keydown', (e) => {
  if (state !== STATE.PLAYING) return;
  if (e.key === 'ArrowLeft')  moveLane(-1);
  if (e.key === 'ArrowRight') moveLane(1);
  if (e.key === 'ArrowUp' || e.key === ' ') doJump();
});

function moveLane(dir) {
  const next = Math.max(0, Math.min(LANES - 1, game.targetLane + dir));
  if (next === game.targetLane) return;
  // start from current visual position
  game.lane = game.targetLane;
  game.targetLane = next;
  game.laneShift = 0;
}
function doJump() {
  if (game.jumping) return;
  game.jumping = true; game.jumpT = 0;
  sfx.jump();
}

// ============================================================
// UI / SCREENS
// ============================================================
function $(id) { return document.getElementById(id); }
function hideAllScreens() {
  ['menu','garage','victory','gameover','pause-screen'].forEach(id => $(id).classList.add('hidden'));
}
function showHUD(on) {
  $('hud').classList.toggle('hidden', !on);
  $('btn-pause').classList.toggle('hidden', !on);
}
function updateHUD() {
  $('lives').textContent = '❤️'.repeat(Math.max(0, game.lives)) || '💀';
  $('coins').textContent = '🪙 ' + game.coins;
  $('score').textContent = '🏆 ' + game.score;
  $('level-label').textContent = `Mundo ${game.worldIdx + 1} · ${WORLDS[game.worldIdx].name} · Fase ${(game.level % LEVELS_PER_WORLD) + 1}`;
}
function showMenu() {
  state = STATE.MENU;
  hideAllScreens();
  showHUD(false);
  $('menu').classList.remove('hidden');
  $('menu-coins').textContent = save.coins;
  $('menu-best').textContent = save.best;
}
function winLevel() {
  state = STATE.VICTORY;
  sfx.victory();
  if (navigator.vibrate) navigator.vibrate([60, 40, 60]);
  save.coins += game.coins;
  if (game.score > save.best) save.best = game.score;
  if (game.level >= save.level) save.level = Math.min(TOTAL_LEVELS - 1, game.level + 1);
  saveSave();
  showHUD(false);
  $('victory').classList.remove('hidden');
  $('v-coins').textContent = game.coins;
  $('v-score').textContent = game.score;
  // If finished all levels, loop back
  if (game.level >= TOTAL_LEVELS - 1) {
    $('victory').querySelector('h2').textContent = '👑 Você venceu tudo!';
  } else {
    $('victory').querySelector('h2').textContent = '🏁 Fase Completa!';
  }
}
function gameOver() {
  state = STATE.GAMEOVER;
  sfx.gameover();
  if (navigator.vibrate) navigator.vibrate(300);
  save.coins += Math.floor(game.coins / 2);
  if (game.score > save.best) save.best = game.score;
  saveSave();
  showHUD(false);
  $('gameover').classList.remove('hidden');
  $('go-coins').textContent = Math.floor(game.coins / 2);
  $('go-score').textContent = game.score;
}

function renderGarage() {
  const list = $('bikes-list');
  list.innerHTML = '';
  BIKES.forEach(b => {
    const owned = save.bikes.includes(b.id);
    const selected = save.bike === b.id;
    const card = document.createElement('div');
    card.className = 'bike-card' + (selected ? ' selected' : '') + (!owned ? ' locked' : '');
    card.innerHTML = `
      <div class="bike-preview" style="background:${b.color}; box-shadow:0 0 12px ${b.color}66;"></div>
      <div class="bike-name">${b.name}</div>
      <div class="bike-cost">${owned ? (selected ? '✓ Selecionada' : 'Tocar para usar') : '🪙 ' + b.cost}</div>
    `;
    card.addEventListener('click', () => {
      sfx.click();
      if (owned) {
        save.bike = b.id;
        saveSave();
        renderGarage();
      } else if (save.coins >= b.cost) {
        save.coins -= b.cost;
        save.bikes.push(b.id);
        save.bike = b.id;
        saveSave();
        renderGarage();
      } else {
        card.animate(
          [{ transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(0)' }],
          { duration: 200 }
        );
      }
    });
    list.appendChild(card);
  });
}

// ============================================================
// BUTTONS
// ============================================================
$('btn-play').addEventListener('click', () => { sfx.click(); audio(); startLevel(save.level); });
$('btn-garage').addEventListener('click', () => { sfx.click(); hideAllScreens(); $('garage').classList.remove('hidden'); renderGarage(); });
$('btn-garage-back').addEventListener('click', () => { sfx.click(); showMenu(); });
$('btn-reset').addEventListener('click', () => {
  if (confirm('Resetar todo o progresso?')) {
    save = { ...defaultSave };
    saveSave();
    showMenu();
  }
});
$('btn-next').addEventListener('click', () => { sfx.click(); startLevel(Math.min(TOTAL_LEVELS - 1, game.level + 1)); });
$('btn-victory-menu').addEventListener('click', () => { sfx.click(); showMenu(); });
$('btn-retry').addEventListener('click', () => { sfx.click(); startLevel(game.level); });
$('btn-go-menu').addEventListener('click', () => { sfx.click(); showMenu(); });

$('btn-pause').addEventListener('click', () => {
  if (state !== STATE.PLAYING) return;
  state = STATE.PAUSED;
  $('pause-screen').classList.remove('hidden');
  showHUD(false);
});
$('btn-resume').addEventListener('click', () => {
  sfx.click();
  state = STATE.PLAYING;
  $('pause-screen').classList.add('hidden');
  showHUD(true);
});
$('btn-pause-menu').addEventListener('click', () => { sfx.click(); showMenu(); });

// Prevent page scroll on touch
document.addEventListener('touchmove', (e) => { e.preventDefault(); }, { passive: false });
document.addEventListener('gesturestart', (e) => e.preventDefault());

// Init
showMenu();
requestAnimationFrame(loop);

})();
