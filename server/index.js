// Warhawk-FF game server: serves the client and runs the authoritative
// simulation (projectiles, damage, scoring, respawns and AI bots).
// Clients own their ship movement; the server owns everything that hurts.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import {
  WORLD,
  groundLevel,
  spawnPoint,
  v3,
  eulerToQuat,
  forwardOf,
  steerToward
} from '../shared/world.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
const SHARED = path.join(ROOT, 'shared');
const VENDOR = path.join(ROOT, 'node_modules', 'three', 'build');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

const server = http.createServer((req, res) => {
  let urlPath;
  try {
    urlPath = decodeURIComponent(req.url.split('?')[0]);
  } catch {
    res.writeHead(400);
    return res.end();
  }
  if (urlPath === '/') urlPath = '/index.html';

  let base = PUBLIC;
  let rel = urlPath;
  if (urlPath.startsWith('/vendor/')) {
    base = VENDOR;
    rel = urlPath.slice('/vendor'.length);
  } else if (urlPath.startsWith('/shared/')) {
    base = SHARED;
    rel = urlPath.slice('/shared'.length);
  }
  const file = path.normalize(path.join(base, rel));
  if (!file.startsWith(base + path.sep)) {
    res.writeHead(403);
    return res.end();
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404);
      return res.end('not found');
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});

// --- game state ------------------------------------------------------------

const players = new Map(); // id -> player
const bullets = [];
const missiles = [];
let events = [];
let nextId = 1;
let nextMissileId = 1;
let spawnCounter = 0;

const BOT_NAMES = ['Talon', 'Viper', 'Raven'];
const BOT_COUNT = 3;

function now() {
  return Date.now() / 1000;
}

function r2(n) {
  return Math.round(n * 100) / 100;
}

function pushEvent(e) {
  events.push(e);
}

function makePlayer(name, bot) {
  const p = {
    id: nextId++,
    name: String(name).slice(0, 16) || 'Pilot',
    bot,
    ws: null,
    p: { x: 0, y: 200, z: 0 },
    q: [0, 0, 0, 1],
    v: { x: 0, y: 0, z: 0 },
    mode: 'flight',
    hp: WORLD.ship.hp,
    alive: false,
    score: 0,
    deaths: 0,
    mgOn: false,
    aim: { x: 0, y: 0, z: -1 },
    mgAcc: 0,
    missileReadyAt: 0,
    respawnAt: now(),
    protectUntil: 0,
    // bot-only flight state
    yaw: 0,
    pitch: 0,
    roll: 0,
    targetId: null,
    retargetAt: 0,
    aimWobble: { x: 0, y: 0, z: 0 }
  };
  players.set(p.id, p);
  return p;
}

function spawn(p) {
  const sp = spawnPoint(spawnCounter++);
  p.p = { x: sp.x, y: sp.y, z: sp.z };
  p.yaw = sp.yaw;
  p.pitch = 0;
  p.roll = 0;
  p.q = eulerToQuat(p.yaw, 0, 0);
  p.v = v3.scale(forwardOf(p.q), 60);
  p.hp = WORLD.ship.hp;
  p.alive = true;
  p.mode = 'flight';
  p.mgOn = false;
  p.protectUntil = now() + WORLD.spawnProtect;
  pushEvent({ e: 'spawn', id: p.id, p: { x: r2(p.p.x), y: r2(p.p.y), z: r2(p.p.z) }, yaw: sp.yaw });
}

function die(victim, killerId, weapon) {
  if (!victim.alive) return;
  victim.alive = false;
  victim.mgOn = false;
  victim.deaths++;
  victim.respawnAt = now() + WORLD.respawnDelay;
  const killer = players.get(killerId);
  if (killer && killer !== victim) killer.score++;
  pushEvent({
    e: 'kill',
    killer: killer ? killer.id : victim.id,
    victim: victim.id,
    weapon,
    p: { x: r2(victim.p.x), y: r2(victim.p.y), z: r2(victim.p.z) }
  });
  // missiles chasing the victim go dumb
  for (const m of missiles) {
    if (m.target === victim.id) m.target = null;
  }
}

function damage(victim, amount, shooterId, weapon) {
  if (!victim.alive || now() < victim.protectUntil) return;
  victim.hp -= amount;
  pushEvent({ e: 'hit', target: victim.id, shooter: shooterId, dmg: amount });
  if (victim.hp <= 0) die(victim, shooterId, weapon);
}

function fireMissile(shooter, aim, targetId) {
  const t = now();
  if (!shooter.alive || t < shooter.missileReadyAt) return;
  const target = players.get(targetId);
  const validTarget =
    target && target.alive && target !== shooter && v3.dist(shooter.p, target.p) < WORLD.missile.lockRange * 1.2;
  const dir = v3.norm(aim);
  shooter.missileReadyAt = t + WORLD.missile.reload;
  missiles.push({
    id: nextMissileId++,
    owner: shooter.id,
    target: validTarget ? target.id : null,
    p: v3.add(shooter.p, v3.scale(dir, 10)),
    v: v3.scale(dir, WORLD.missile.speed * 0.55),
    ttl: WORLD.missile.ttl
  });
  pushEvent({ e: 'launch', id: shooter.id });
}

function explodeMissile(m, directHitId) {
  pushEvent({ e: 'boom', p: { x: r2(m.p.x), y: r2(m.p.y), z: r2(m.p.z) }, big: true });
  for (const p of players.values()) {
    if (!p.alive) continue;
    if (p.id === directHitId) {
      damage(p, WORLD.missile.damage, m.owner, 'missile');
      continue;
    }
    const d = v3.dist(p.p, m.p);
    if (d < WORLD.missile.splash) {
      damage(p, Math.ceil(WORLD.missile.damage * (1 - d / WORLD.missile.splash)), m.owner, 'missile');
    }
  }
}

// Closest distance between point c and segment a->b.
function segPointDist(a, b, c) {
  const ab = v3.sub(b, a);
  const len2 = v3.dot(ab, ab);
  let t = len2 > 0 ? v3.dot(v3.sub(c, a), ab) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return v3.dist(v3.add(a, v3.scale(ab, t)), c);
}

// --- bots -------------------------------------------------------------------

function botThink(bot, dt) {
  const t = now();
  if (!bot.alive) return;

  // pick / refresh target
  let target = players.get(bot.targetId);
  if (!target || !target.alive || t > bot.retargetAt) {
    let best = null;
    let bestD = Infinity;
    for (const p of players.values()) {
      if (p === bot || !p.alive) continue;
      const d = v3.dist(p.p, bot.p);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    target = best;
    bot.targetId = best ? best.id : null;
    bot.retargetAt = t + 2 + Math.random() * 2;
    bot.aimWobble = {
      x: (Math.random() - 0.5) * 0.06,
      y: (Math.random() - 0.5) * 0.06,
      z: (Math.random() - 0.5) * 0.06
    };
  }

  // pick a point to fly toward
  let goal = target ? target.p : { x: 0, y: 220, z: 0 };
  if (Math.hypot(bot.p.x, bot.p.z) > WORLD.boundary) goal = { x: 0, y: 250, z: 0 };

  const fwd = forwardOf(bot.q);
  const ahead = v3.add(bot.p, v3.scale(fwd, 140));
  const clearance = bot.p.y - groundLevel(ahead.x, ahead.z);
  let to = v3.sub(goal, bot.p);
  const dist = v3.len(to) || 1;
  to = v3.scale(to, 1 / dist);
  if (clearance < 45) to = { x: to.x * 0.3, y: 1, z: to.z * 0.3 }; // pull up

  const desiredYaw = Math.atan2(-to.x, -to.z);
  const desiredPitch = Math.asin(Math.max(-1, Math.min(1, to.y)));
  const turn = 1.4 * dt;
  let dYaw = desiredYaw - bot.yaw;
  while (dYaw > Math.PI) dYaw -= Math.PI * 2;
  while (dYaw < -Math.PI) dYaw += Math.PI * 2;
  bot.yaw += Math.max(-turn, Math.min(turn, dYaw));
  bot.pitch += Math.max(-turn, Math.min(turn, desiredPitch - bot.pitch));
  bot.pitch = Math.max(-1.1, Math.min(1.1, bot.pitch));
  const targetRoll = Math.max(-1, Math.min(1, dYaw * 1.6));
  bot.roll += (targetRoll - bot.roll) * Math.min(1, dt * 4);
  bot.q = eulerToQuat(bot.yaw, bot.pitch, bot.roll);

  const speed = dist > 600 ? 100 : 78;
  bot.v = v3.scale(forwardOf(bot.q), speed);
  bot.p = v3.add(bot.p, v3.scale(bot.v, dt));

  if (bot.p.y > WORLD.ceiling) bot.p.y = WORLD.ceiling;
  if (bot.p.y < groundLevel(bot.p.x, bot.p.z) + 3) {
    die(bot, bot.id, 'crash');
    return;
  }

  // weapons
  bot.mgOn = false;
  if (target) {
    const f = forwardOf(bot.q);
    const dir = v3.norm(v3.sub(target.p, bot.p));
    const cos = v3.dot(f, dir);
    if (cos > 0.995 && dist < 700) {
      bot.mgOn = true;
      bot.aim = v3.norm(v3.add(dir, bot.aimWobble));
    }
    if (cos > 0.99 && dist < 1100 && t >= bot.missileReadyAt) {
      fireMissile(bot, dir, target.id);
    }
  }
}

// --- simulation tick ---------------------------------------------------------

const TICK = 1 / 30;

function tick() {
  const t = now();
  const dt = TICK;

  for (const p of players.values()) {
    if (p.bot) botThink(p, dt);

    // machine-gun fire (humans and bots share this path)
    if (p.alive && p.mgOn) {
      p.mgAcc += dt * WORLD.mg.rate;
      while (p.mgAcc >= 1) {
        p.mgAcc -= 1;
        const dir = v3.norm(p.aim);
        bullets.push({
          owner: p.id,
          p: v3.add(p.p, v3.scale(dir, 12)),
          v: v3.scale(dir, WORLD.mg.speed),
          ttl: WORLD.mg.ttl
        });
      }
    } else {
      p.mgAcc = 0;
    }

    // respawns
    if (!p.alive && t >= p.respawnAt && (p.bot || p.ws)) spawn(p);
  }

  // bullets
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    const np = v3.add(b.p, v3.scale(b.v, dt));
    let dead = false;
    for (const p of players.values()) {
      if (p.id === b.owner || !p.alive || t < p.protectUntil) continue;
      if (segPointDist(b.p, np, p.p) <= WORLD.ship.radius + 2) {
        damage(p, WORLD.mg.damage, b.owner, 'mg');
        dead = true;
        break;
      }
    }
    b.p = np;
    b.ttl -= dt;
    if (dead || b.ttl <= 0 || b.p.y < groundLevel(b.p.x, b.p.z)) bullets.splice(i, 1);
  }

  // missiles
  for (let i = missiles.length - 1; i >= 0; i--) {
    const m = missiles[i];
    const target = m.target ? players.get(m.target) : null;
    let dir = v3.norm(m.v);
    if (target && target.alive) {
      const des = v3.norm(v3.sub(target.p, m.p));
      dir = steerToward(dir, des, WORLD.missile.turnRate * dt);
    }
    const speed = Math.min(WORLD.missile.speed, v3.len(m.v) + 130 * dt);
    m.v = v3.scale(dir, speed);
    m.p = v3.add(m.p, v3.scale(m.v, dt));
    m.ttl -= dt;

    let boomTarget = null;
    if (target && target.alive && v3.dist(m.p, target.p) < WORLD.ship.radius + 6) {
      boomTarget = target.id;
    } else {
      for (const p of players.values()) {
        if (p.id === m.owner || !p.alive) continue;
        if (v3.dist(m.p, p.p) < WORLD.ship.radius + 4) {
          boomTarget = p.id;
          break;
        }
      }
    }
    if (boomTarget !== null || m.ttl <= 0 || m.p.y < groundLevel(m.p.x, m.p.z)) {
      explodeMissile(m, boomTarget);
      missiles.splice(i, 1);
    }
  }
}

// --- networking ----------------------------------------------------------------

function snapshot() {
  return JSON.stringify({
    t: 'snap',
    time: r2(now()),
    players: [...players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      bot: p.bot,
      p: { x: r2(p.p.x), y: r2(p.p.y), z: r2(p.p.z) },
      q: p.q.map(r2),
      v: { x: r2(p.v.x), y: r2(p.v.y), z: r2(p.v.z) },
      mode: p.mode,
      hp: Math.max(0, Math.round(p.hp)),
      alive: p.alive,
      score: p.score,
      deaths: p.deaths,
      prot: now() < p.protectUntil,
      mg: p.mgOn,
      mr: r2(Math.max(0, p.missileReadyAt - now()))
    })),
    missiles: missiles.map((m) => ({
      id: m.id,
      tgt: m.target,
      p: { x: r2(m.p.x), y: r2(m.p.y), z: r2(m.p.z) },
      v: { x: r2(m.v.x), y: r2(m.v.y), z: r2(m.v.z) }
    })),
    events
  });
}

function broadcast() {
  const msg = snapshot();
  events = [];
  for (const p of players.values()) {
    if (p.ws && p.ws.readyState === 1) p.ws.send(msg);
  }
}

const wss = new WebSocketServer({ server });

wss.on('connection', (ws) => {
  let me = null;

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (!me) {
      if (msg.t === 'join') {
        me = makePlayer(msg.name, false);
        me.ws = ws;
        ws.send(JSON.stringify({ t: 'welcome', id: me.id }));
        pushEvent({ e: 'join', id: me.id, name: me.name });
        spawn(me);
      }
      return;
    }
    switch (msg.t) {
      case 'state': {
        if (!me.alive) break;
        const ok = (n) => Number.isFinite(n);
        if (!msg.p || !ok(msg.p.x) || !ok(msg.p.y) || !ok(msg.p.z)) break;
        if (!Array.isArray(msg.q) || msg.q.length !== 4 || !msg.q.every(ok)) break;
        me.p = { x: msg.p.x, y: msg.p.y, z: msg.p.z };
        me.q = msg.q;
        if (msg.v && ok(msg.v.x) && ok(msg.v.y) && ok(msg.v.z)) me.v = msg.v;
        if (msg.mode === 'flight' || msg.mode === 'hover') me.mode = msg.mode;
        break;
      }
      case 'mg': {
        me.mgOn = me.alive && !!msg.on;
        if (msg.aim && Number.isFinite(msg.aim.x)) me.aim = v3.norm(msg.aim);
        break;
      }
      case 'missile': {
        if (msg.aim && Number.isFinite(msg.aim.x)) {
          fireMissile(me, msg.aim, msg.target | 0);
        }
        break;
      }
      case 'crash': {
        die(me, me.id, 'crash');
        break;
      }
    }
  });

  ws.on('close', () => {
    if (me) {
      pushEvent({ e: 'leave', id: me.id, name: me.name });
      players.delete(me.id);
    }
  });
});

// --- boot ------------------------------------------------------------------

for (let i = 0; i < BOT_COUNT; i++) {
  const bot = makePlayer(BOT_NAMES[i % BOT_NAMES.length], true);
  bot.respawnAt = now() + 1 + i;
}

let tickNo = 0;
setInterval(() => {
  tick();
  if (++tickNo % 2 === 0) broadcast();
}, TICK * 1000);

const PORT = process.env.PORT || 8080;
server.listen(PORT, () => {
  console.log(`Warhawk-FF server: http://localhost:${PORT}`);
});
