// DOM HUD: health, speed, missile state, lock ring, radar, killfeed,
// scoreboard, center messages and damage feedback.

export class Hud {
  constructor() {
    this.el = (id) => document.getElementById(id);
    this.root = this.el('hud');
    this.radar = this.el('radar').getContext('2d');
    this.feedTimers = [];

    const flash = document.createElement('div');
    flash.id = 'damageflash';
    document.body.appendChild(flash);
    this.flash = flash;

    const marker = document.createElement('div');
    marker.id = 'hitmarker';
    marker.textContent = '+';
    document.body.appendChild(marker);
    this.marker = marker;
    this.markerTtl = 0;
  }

  show(on) {
    this.root.classList.toggle('hidden', !on);
  }

  setStatus(hp, mode, speedKmh, throttle, boost) {
    const fill = this.el('healthfill');
    fill.style.width = `${Math.max(0, hp)}%`;
    fill.classList.toggle('low', hp < 35);
    this.el('mode').textContent = mode === 'hover' ? 'HOVER' : boost ? 'BOOST' : 'FLYG';
    this.el('speed').textContent = Math.round(speedKmh);
    this.el('throttlefill').style.width = `${Math.round(throttle * 100)}%`;
  }

  setMissile(secondsLeft) {
    const el = this.el('missileready');
    if (secondsLeft <= 0) {
      el.textContent = 'KLAR';
      el.classList.remove('loading');
    } else {
      el.textContent = `LADDAR ${secondsLeft.toFixed(1)}`;
      el.classList.add('loading');
    }
  }

  // state: null | 'locking' | 'locked'; screen: {x, y} pixels
  setLock(state, screen) {
    const ring = this.el('lockring');
    if (!state || !screen) {
      ring.classList.add('hidden');
      return;
    }
    ring.classList.remove('hidden');
    ring.classList.toggle('locked', state === 'locked');
    ring.classList.toggle('locking', state === 'locking');
    ring.style.left = `${screen.x}px`;
    ring.style.top = `${screen.y}px`;
  }

  message(text, ms = 1800) {
    const el = this.el('message');
    el.textContent = text;
    el.classList.remove('hidden');
    clearTimeout(this.msgTimer);
    if (ms > 0) this.msgTimer = setTimeout(() => el.classList.add('hidden'), ms);
  }

  clearMessage() {
    this.el('message').classList.add('hidden');
  }

  killfeed(text, mine) {
    const feed = this.el('killfeed');
    const div = document.createElement('div');
    div.textContent = text;
    if (mine) div.className = 'me';
    feed.prepend(div);
    while (feed.children.length > 6) feed.lastChild.remove();
    setTimeout(() => div.remove(), 7000);
  }

  scoreboard(players, myId, visible) {
    const tbl = this.el('scoreboard');
    tbl.classList.toggle('hidden', !visible);
    if (!visible) return;
    const body = tbl.querySelector('tbody');
    const rows = [...players]
      .sort((a, b) => b.score - a.score || a.deaths - b.deaths)
      .map(
        (p) =>
          `<tr class="${p.id === myId ? 'me' : ''}"><td>${esc(p.name)}${p.bot ? ' 🤖' : ''}</td>` +
          `<td>${p.score}</td><td>${p.deaths}</td></tr>`
      );
    body.innerHTML = rows.join('');
  }

  damageFlash() {
    this.flash.style.opacity = '1';
    clearTimeout(this.flashTimer);
    this.flashTimer = setTimeout(() => (this.flash.style.opacity = '0'), 120);
  }

  hitmarker() {
    this.markerTtl = 0.18;
    this.marker.style.opacity = '1';
  }

  update(dt) {
    if (this.markerTtl > 0) {
      this.markerTtl -= dt;
      if (this.markerTtl <= 0) this.marker.style.opacity = '0';
    }
  }

  drawRadar(self, others, range = 1500) {
    const ctx = this.radar;
    const S = 170;
    const R = S / 2;
    ctx.clearRect(0, 0, S, S);
    ctx.strokeStyle = 'rgba(110,170,220,0.35)';
    ctx.beginPath();
    ctx.arc(R, R, R * 0.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(R, 6);
    ctx.lineTo(R, S - 6);
    ctx.moveTo(6, R);
    ctx.lineTo(S - 6, R);
    ctx.stroke();

    // own ship: triangle pointing up (radar rotates with heading)
    ctx.fillStyle = '#ffd24a';
    ctx.beginPath();
    ctx.moveTo(R, R - 6);
    ctx.lineTo(R - 4, R + 5);
    ctx.lineTo(R + 4, R + 5);
    ctx.fill();

    const cos = Math.cos(-self.yaw);
    const sin = Math.sin(-self.yaw);
    for (const o of others) {
      if (!o.alive) continue;
      const dx = o.p.x - self.x;
      const dz = o.p.z - self.z;
      // world -> radar (forward = up)
      let rx = dx * cos - dz * sin;
      let rz = dx * sin + dz * cos;
      const d = Math.hypot(rx, rz);
      const k = (Math.min(d, range) / range) * (R - 8);
      const len = d || 1;
      rx = (rx / len) * k;
      rz = (rz / len) * k;
      ctx.fillStyle = d > range ? 'rgba(255,90,70,0.45)' : '#ff5a46';
      ctx.beginPath();
      ctx.arc(R + rx, R + rz, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
