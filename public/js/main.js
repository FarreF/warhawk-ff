// Warhawk-FF client: rendering, prediction for the local ship, interpolation
// for remote ships, lock-on logic, HUD and game feel. The server owns damage
// and score.

import * as THREE from '/vendor/three.module.js';
import { WORLD } from '/shared/world.js';
import { Input } from './input.js';
import { Touch } from './touch.js';
import { Controls } from './controls.js';
import { Net } from './net.js';
import { LocalShip } from './flight.js';
import { makeShipMesh, makeMissileMesh, animateShip } from './ships.js';
import { buildWorld } from './terrain.js';
import { Effects } from './effects.js';
import { Hud } from './hud.js';
import { Sfx } from './sfx.js';

// --- three.js setup ---------------------------------------------------------

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.domElement.className = 'game';
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.5, 6000);
const BASE_FOV = 72;
camera.position.set(0, 300, 400);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

const world = buildWorld(scene);

// --- game objects -------------------------------------------------------------

const input = new Input(renderer.domElement);
const touch = new Touch();
const controls = new Controls(input, touch);
const net = new Net();
const hud = new Hud();
const sfx = new Sfx();
const effects = new Effects(scene);
const ship = new LocalShip();

const speedlines = document.createElement('div');
speedlines.id = 'speedlines';
document.body.appendChild(speedlines);

let myMesh = null;
let myInfo = null;
const remotes = new Map();
const missileMeshes = new Map();
let latestSnap = null;
let joined = false;
let dead = { active: false, until: 0, text: '' };
let shake = 0;

const SNAP_INTERVAL = 1 / 15;
const names = new Map();

// lock-on
let lockTargetId = null;
let lockTimer = 0;
let lockedPlayed = false;
let lockTickAcc = 0;

// fire / sync
let mgWasOn = false;
let mgTracerAcc = 0;
let stateAcc = 0;
let trailAcc = 0;

// scratch
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const _e1 = new THREE.Euler();
const _engineOff = new THREE.Vector3(0, 0, 6);

// --- menu / join ----------------------------------------------------------------

const menu = document.getElementById('menu');
const nameInput = document.getElementById('name');
const menuError = document.getElementById('menuerror');
nameInput.value = localStorage.getItem('whff-name') || '';

document.getElementById('play').addEventListener('click', join);
nameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') join();
});

function join() {
  const name = nameInput.value.trim() || 'Pilot';
  localStorage.setItem('whff-name', name);
  sfx.init();
  sfx.resume();
  sfx.startEngine();
  sfx.startMusic();
  menuError.classList.add('hidden');
  net.connect(name);
}

net.onWelcome = () => {
  joined = true;
  menu.classList.add('hidden');
  hud.show(true);
  myMesh = makeShipMesh(net.id);
  scene.add(myMesh);
  if (!touch.enabled) renderer.domElement.requestPointerLock();
};

net.onClose = () => {
  menuError.textContent = joined ? 'Anslutningen till servern bröts.' : 'Kunde inte ansluta till servern.';
  menuError.classList.remove('hidden');
  joined = false;
  hud.show(false);
  menu.classList.remove('hidden');
};

// --- snapshot handling -----------------------------------------------------------

net.onSnapshot = (snap) => {
  latestSnap = snap;
  const at = performance.now() / 1000;
  const seen = new Set();

  for (const p of snap.players) {
    names.set(p.id, p.name);
    if (p.id === net.id) {
      myInfo = p;
      continue;
    }
    seen.add(p.id);
    let r = remotes.get(p.id);
    if (!r) {
      r = { mesh: makeShipMesh(p.id), buf: [], data: p, tracerAcc: 0, trailAcc: 0 };
      scene.add(r.mesh);
      remotes.set(p.id, r);
    }
    r.data = p;
    r.buf.push({ at, p: p.p, q: p.q });
    if (r.buf.length > 4) r.buf.shift();
  }
  for (const [id, r] of remotes) {
    if (!seen.has(id)) {
      scene.remove(r.mesh);
      remotes.delete(id);
    }
  }

  const seenM = new Set();
  for (const m of snap.missiles) {
    seenM.add(m.id);
    let mm = missileMeshes.get(m.id);
    if (!mm) {
      mm = { mesh: makeMissileMesh(), data: m, smokeAcc: 0 };
      mm.mesh.position.set(m.p.x, m.p.y, m.p.z);
      scene.add(mm.mesh);
      missileMeshes.set(m.id, mm);
    }
    mm.data = m;
  }
  for (const [id, mm] of missileMeshes) {
    if (!seenM.has(id)) {
      scene.remove(mm.mesh);
      missileMeshes.delete(id);
    }
  }

  for (const ev of snap.events) handleEvent(ev);
};

function nameOf(id) {
  return names.get(id) || '???';
}

function handleEvent(ev) {
  switch (ev.e) {
    case 'hit':
      if (ev.target === net.id) {
        hud.damageFlash();
        sfx.burst({ freq: 500, dur: 0.1, vol: 0.1 });
        shake = Math.min(1.4, shake + 0.5);
      }
      if (ev.shooter === net.id) {
        hud.hitmarker();
        sfx.hit();
      }
      break;
    case 'boom': {
      _v1.set(ev.p.x, ev.p.y, ev.p.z);
      effects.explosion(_v1, ev.big);
      if (ship.alive) {
        const d = _v1.distanceTo(ship.pos);
        if (d < 900) sfx.boom(ev.big);
        if (d < 160) shake = Math.min(2, shake + (1 - d / 160) * 1.6);
      }
      break;
    }
    case 'kill': {
      const weapon = ev.weapon === 'missile' ? '🚀' : ev.weapon === 'crash' ? '💥' : '✚';
      const mine = ev.killer === net.id || ev.victim === net.id;
      if (ev.weapon === 'crash' || ev.killer === ev.victim) {
        hud.killfeed(`${nameOf(ev.victim)} kraschade 💥`, mine);
      } else {
        hud.killfeed(`${nameOf(ev.killer)} ${weapon} ${nameOf(ev.victim)}`, mine);
      }
      _v1.set(ev.p.x, ev.p.y, ev.p.z);
      effects.explosion(_v1, true);
      if (ev.victim === net.id) {
        ship.alive = false;
        shake = 2;
        dead.active = true;
        dead.until = performance.now() / 1000 + WORLD.respawnDelay;
        dead.text =
          ev.killer === ev.victim || ev.weapon === 'crash'
            ? 'DU KRASCHADE'
            : `NEDSKJUTEN AV ${nameOf(ev.killer).toUpperCase()}`;
        document.getElementById('deathtext').textContent = dead.text;
        document.getElementById('deathscreen').classList.remove('hidden');
      } else if (ev.killer === net.id) {
        hud.message(`Du sköt ner ${nameOf(ev.victim)}!`);
      }
      break;
    }
    case 'spawn':
      if (ev.id === net.id) {
        ship.reset(ev.p, ev.yaw);
        dead.active = false;
        document.getElementById('deathscreen').classList.add('hidden');
        hud.clearMessage();
        lockTargetId = null;
        lockTimer = 0;
      }
      break;
    case 'launch':
      if (ship.alive) sfx.launch();
      break;
    case 'join':
      hud.killfeed(`${ev.name} anslöt`, false);
      break;
    case 'leave':
      hud.killfeed(`${ev.name} lämnade`, false);
      break;
  }
}

// --- lock-on -----------------------------------------------------------------------

function updateLock(dt) {
  const M = WORLD.missile;
  if (!ship.alive || (myInfo && myInfo.mr > 0)) {
    lockTargetId = null;
    lockTimer = 0;
    hud.setLock(null);
    return;
  }
  ship.forward(_v1);
  let best = null;
  let bestAngle = M.lockAngle;
  for (const [id, r] of remotes) {
    if (!r.data.alive || r.data.prot) continue;
    _v2.copy(r.mesh.position).sub(ship.pos);
    const dist = _v2.length();
    if (dist > M.lockRange) continue;
    const angle = _v1.angleTo(_v2.normalize());
    if (angle < bestAngle) {
      bestAngle = angle;
      best = id;
    }
  }

  if (best === null) {
    lockTargetId = null;
    lockTimer = 0;
    hud.setLock(null);
    return;
  }
  if (best !== lockTargetId) {
    lockTargetId = best;
    lockTimer = 0;
    lockedPlayed = false;
  }
  lockTimer += dt;
  const locked = lockTimer >= M.lockTime;
  if (locked && !lockedPlayed) {
    sfx.locked();
    lockedPlayed = true;
  }
  if (!locked) {
    lockTickAcc += dt;
    if (lockTickAcc > 0.15) {
      lockTickAcc = 0;
      sfx.lockTick();
    }
  }

  const r = remotes.get(lockTargetId);
  _v2.copy(r.mesh.position).project(camera);
  hud.setLock(locked ? 'locked' : 'locking', {
    x: (_v2.x * 0.5 + 0.5) * innerWidth,
    y: (-_v2.y * 0.5 + 0.5) * innerHeight
  });
}

function fireMissile() {
  if (!ship.alive || (myInfo && myInfo.mr > 0)) return;
  const locked = lockTargetId !== null && lockTimer >= WORLD.missile.lockTime;
  ship.forward(_v1);
  net.send({
    t: 'missile',
    aim: { x: _v1.x, y: _v1.y, z: _v1.z },
    target: locked ? lockTargetId : 0
  });
}

// --- main loop -----------------------------------------------------------------------

let lastT = performance.now() / 1000;

function frame() {
  requestAnimationFrame(frame);
  const t = performance.now() / 1000;
  const dt = Math.min(0.05, t - lastT);
  lastT = t;

  world.update(dt, camera);

  if (joined) {
    const ctrl = controls.sample(dt);

    // keyboard one-shots
    for (const code of input.consumeToggles()) {
      if (code === 'KeyM') {
        hud.message(sfx.toggleMute() ? 'LJUD AV' : 'LJUD PÅ', 900);
        continue;
      }
      if (!ship.alive) continue;
      if (code === 'KeyF') {
        ship.toggleMode();
        hud.message(ship.mode === 'hover' ? 'HOVERLÄGE' : 'FLYGLÄGE', 900);
      }
      if (code === 'KeyE') fireMissile();
    }
    if (input.mouseRight) {
      input.mouseRight = false;
      fireMissile();
    }
    if (ctrl.modeToggle && ship.alive) {
      ship.toggleMode();
      hud.message(ship.mode === 'hover' ? 'HOVERLÄGE' : 'FLYGLÄGE', 900);
    }
    if (ctrl.missile) fireMissile();

    // local flight
    if (ship.alive && ctrl.active) {
      const crash = ship.update(dt, ctrl);
      if (crash) {
        net.send({ t: 'crash' });
        effects.explosion(ship.pos, true);
        sfx.boom(true);
        shake = 2;
      }
    }

    // machine gun
    const mgOn = ship.alive && ctrl.active && ctrl.fire;
    ship.forward(_v1);
    if (mgOn !== mgWasOn) {
      mgWasOn = mgOn;
      net.send({ t: 'mg', on: mgOn, aim: { x: _v1.x, y: _v1.y, z: _v1.z } });
    }
    if (mgOn) {
      mgTracerAcc += dt * WORLD.mg.rate;
      while (mgTracerAcc >= 1) {
        mgTracerAcc -= 1;
        _v2.copy(ship.pos).addScaledVector(_v1, 12);
        effects.tracer(_v2, _v1, WORLD.mg.speed);
        effects.muzzle(_v2, _v1);
        sfx.gun();
      }
    } else {
      mgTracerAcc = 0;
    }

    // periodic state + aim sync
    stateAcc += dt;
    if (stateAcc >= 0.05) {
      stateAcc = 0;
      if (ship.alive) {
        net.sendState(ship);
        if (mgOn) net.send({ t: 'mg', on: true, aim: { x: _v1.x, y: _v1.y, z: _v1.z } });
      }
    }

    // engine contrails
    if (ship.alive) {
      trailAcc += dt;
      const interval = ship.boost ? 0.03 : 0.07;
      if (ship.speed > 60 && trailAcc >= interval) {
        trailAcc = 0;
        _v2.copy(_engineOff).applyQuaternion(ship.quat).add(ship.pos);
        effects.contrail(_v2, ship.boost);
      }
    }

    updateLock(dt);
    updateRemotes(t);
    updateMissiles(dt);
    updateMyMesh(dt);
    updateCamera(dt, ctrl);
    updateHud(dt, t, ctrl);
  }

  if (shake > 0) shake = Math.max(0, shake - dt * 3);
  effects.update(dt);
  hud.update(dt);
  renderer.render(scene, camera);
}

function updateRemotes(t) {
  const renderAt = t - SNAP_INTERVAL * 1.6;
  for (const [, r] of remotes) {
    r.mesh.visible = r.data.alive && (!r.data.prot || Math.floor(t * 8) % 2 === 0);
    const buf = r.buf;
    if (buf.length === 0) continue;
    let a = buf[0];
    let b = buf[buf.length - 1];
    for (let i = 0; i < buf.length - 1; i++) {
      if (buf[i].at <= renderAt && buf[i + 1].at >= renderAt) {
        a = buf[i];
        b = buf[i + 1];
        break;
      }
    }
    const span = b.at - a.at;
    const k = span > 0 ? THREE.MathUtils.clamp((renderAt - a.at) / span, 0, 1) : 1;
    r.mesh.position.set(
      a.p.x + (b.p.x - a.p.x) * k,
      a.p.y + (b.p.y - a.p.y) * k,
      a.p.z + (b.p.z - a.p.z) * k
    );
    _q1.set(a.q[0], a.q[1], a.q[2], a.q[3]);
    r.mesh.quaternion.set(b.q[0], b.q[1], b.q[2], b.q[3]);
    r.mesh.quaternion.slerp(_q1, 1 - k).normalize();
    const spd = Math.hypot(r.data.v.x, r.data.v.y, r.data.v.z);
    animateShip(r.mesh, spd, 0);

    if (r.data.alive && r.data.mg) {
      r.tracerAcc += SNAP_INTERVAL / 4;
      if (r.tracerAcc >= 1 / WORLD.mg.rate) {
        r.tracerAcc = 0;
        _v1.set(0, 0, -1).applyQuaternion(r.mesh.quaternion);
        _v2.copy(r.mesh.position).addScaledVector(_v1, 12);
        effects.tracer(_v2, _v1, WORLD.mg.speed);
      }
    }
    if (r.data.alive && spd > 90) {
      r.trailAcc += SNAP_INTERVAL / 4;
      if (r.trailAcc >= 0.07) {
        r.trailAcc = 0;
        _v2.copy(_engineOff).applyQuaternion(r.mesh.quaternion).add(r.mesh.position);
        effects.contrail(_v2, spd > 150);
      }
    }
  }
}

function updateMissiles(dt) {
  for (const [, mm] of missileMeshes) {
    _v1.set(mm.data.p.x, mm.data.p.y, mm.data.p.z);
    mm.mesh.position.lerp(_v1, 1 - Math.exp(-dt * 10));
    _v2.set(mm.data.v.x, mm.data.v.y, mm.data.v.z);
    mm.mesh.position.addScaledVector(_v2, dt * 0.5);
    if (_v2.lengthSq() > 1) {
      _v3.copy(mm.mesh.position).add(_v2);
      mm.mesh.lookAt(_v3);
    }
    mm.smokeAcc += dt;
    if (mm.smokeAcc > 0.04) {
      mm.smokeAcc = 0;
      effects.puff(mm.mesh.position, 2.4, 1.0);
    }
  }
}

function updateMyMesh(dt) {
  if (!myMesh) return;
  myMesh.visible = ship.alive;
  if (!ship.alive) return;
  myMesh.position.copy(ship.pos);
  myMesh.quaternion.copy(ship.quat);
  animateShip(myMesh, ship.boost ? 200 : ship.speed, dt);
  if (myInfo && myInfo.prot) {
    myMesh.visible = Math.floor(performance.now() / 125) % 2 === 0;
  }
}

function updateCamera(dt, ctrl) {
  if (ship.alive) {
    const back = ship.mode === 'hover' ? 13 : 16;
    _v1.set(0, 4.5, back).applyQuaternion(ship.quat).add(ship.pos);
    camera.position.lerp(_v1, 1 - Math.exp(-dt * 6));
    ship.forward(_v2);
    _v3.copy(ship.pos).addScaledVector(_v2, 60);
    camera.lookAt(_v3);

    // boost FOV kick
    const targetFov = ship.boost ? 86 : BASE_FOV;
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 5);
      camera.updateProjectionMatrix();
    }
  } else {
    const tt = performance.now() / 1000;
    _v1.set(ship.pos.x + Math.cos(tt * 0.5) * 60, ship.pos.y + 25, ship.pos.z + Math.sin(tt * 0.5) * 60);
    camera.position.lerp(_v1, 1 - Math.exp(-dt * 2));
    camera.lookAt(ship.pos);
  }

  if (shake > 0.01) {
    camera.rotation.x += (Math.random() - 0.5) * shake * 0.05;
    camera.rotation.y += (Math.random() - 0.5) * shake * 0.05;
    camera.rotation.z += (Math.random() - 0.5) * shake * 0.04;
  }
}

function updateHud(dt, t, ctrl) {
  const hp = myInfo ? myInfo.hp : 100;
  hud.setStatus(hp, ship.mode, ship.speed * 3.6, ship.throttle, ship.boost);
  hud.setMissile(myInfo ? myInfo.mr : 0);
  sfx.setEngine(ship.boost ? 180 : ship.speed, ship.alive);

  // speed lines
  let sl = 0;
  if (ship.alive) {
    if (ship.boost) sl = 0.5;
    else sl = THREE.MathUtils.clamp((ship.speed - 110) / 90, 0, 0.3);
  }
  speedlines.style.opacity = sl.toFixed(2);

  if (latestSnap) {
    hud.scoreboard(latestSnap.players, net.id, input.down('Tab'));
    _e1.setFromQuaternion(ship.quat, 'YXZ');
    hud.drawRadar(
      { x: ship.pos.x, z: ship.pos.z, yaw: _e1.y },
      latestSnap.players.filter((p) => p.id !== net.id)
    );

    if (ship.alive && latestSnap.missiles.some((m) => m.tgt === net.id)) {
      hud.message('⚠ ROBOT PÅ INGÅNG ⚠', 300);
    } else if (ship.outOfBounds && ship.alive) {
      hud.message('VÄND OM!', 300);
    }
  }

  if (dead.active) {
    const left = Math.max(0, dead.until - t);
    document.getElementById('respawncount').textContent = `Ny start om ${left.toFixed(1)} s`;
  }

  if (joined && ship.alive && !ctrl.active && !touch.enabled) {
    hud.message('Klicka för muslås', 300);
  }
}

frame();
