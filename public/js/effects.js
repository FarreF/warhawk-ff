// Pooled visual effects: tracers, muzzle flashes, layered explosions with
// shockwave rings and debris, missile smoke and ship contrails.

import * as THREE from '/vendor/three.module.js';

const _q = new THREE.Quaternion();
const _zNeg = new THREE.Vector3(0, 0, -1);
const GRAV = new THREE.Vector3(0, -34, 0);

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.tracers = [];
    this.booms = [];
    this.rings = [];
    this.debris = [];
    this.smoke = [];

    this.tracerGeo = new THREE.BoxGeometry(0.22, 0.22, 6);
    this.tracerMat = new THREE.MeshBasicMaterial({ color: 0xffe08a });
    this.boomGeo = new THREE.SphereGeometry(1, 12, 10);
    this.ringGeo = new THREE.RingGeometry(0.7, 1, 24);
    this.debrisGeo = new THREE.BoxGeometry(0.6, 0.6, 0.6);
    this.debrisMat = new THREE.MeshStandardMaterial({ color: 0x33373d, flatShading: true });

    this.smokeTex = radialTexture('rgba(120,120,120,', 0.7);
    this.softTex = radialTexture('rgba(255,255,255,', 0.9);
  }

  tracer(pos, dir, speed) {
    const m = new THREE.Mesh(this.tracerGeo, this.tracerMat);
    m.position.copy(pos);
    m.quaternion.copy(_q.setFromUnitVectors(_zNeg, dir));
    this.scene.add(m);
    this.tracers.push({ m, v: dir.clone().multiplyScalar(speed), ttl: 1.2 });
  }

  muzzle(pos, dir) {
    const mat = new THREE.SpriteMaterial({ map: this.softTex, color: 0xffd070, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending });
    const s = new THREE.Sprite(mat);
    s.position.copy(pos).addScaledVector(dir, 2);
    s.scale.set(4, 4, 1);
    this.scene.add(s);
    this.smoke.push({ m: s, ttl: 0.08, max: 0.08, grow: 18, rise: 0, op0: 0.9 });
  }

  explosion(pos, big) {
    const scale = big ? 1 : 0.55;

    // bright flash + fireball
    this._ball(pos, 0xfff0c0, 0.18, 16 * scale);
    this._ball(pos, 0xffa53c, 0.55, 26 * scale);
    this._ball(pos, 0xd64a1e, 0.7, 20 * scale);

    // expanding shockwave ring
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffe6b0, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    const ring = new THREE.Mesh(this.ringGeo, ringMat);
    ring.position.copy(pos);
    ring.rotation.x = -Math.PI / 2;
    this.scene.add(ring);
    this.rings.push({ m: ring, ttl: 0.6, max: 0.6, grow: 70 * scale });

    // rising smoke
    for (let i = 0; i < (big ? 5 : 2); i++) {
      this.puff(
        pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 8, Math.random() * 4, (Math.random() - 0.5) * 8)),
        6 * scale + Math.random() * 4,
        1.6 + Math.random()
      );
    }

    // debris
    const n = big ? 12 : 5;
    for (let i = 0; i < n; i++) {
      const d = new THREE.Mesh(this.debrisGeo, this.debrisMat);
      d.position.copy(pos);
      d.scale.setScalar(0.6 + Math.random() * 1.4);
      this.scene.add(d);
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.9 + 0.1, Math.random() - 0.5).normalize();
      this.debris.push({
        m: d,
        v: dir.multiplyScalar((20 + Math.random() * 40) * scale),
        spin: new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6),
        ttl: 1.4 + Math.random()
      });
    }
  }

  _ball(pos, color, ttl, max) {
    const m = new THREE.Mesh(this.boomGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.position.copy(pos);
    this.scene.add(m);
    this.booms.push({ m, ttl, max, life: ttl });
  }

  puff(pos, scale = 3, ttl = 1.4) {
    const mat = new THREE.SpriteMaterial({ map: this.smokeTex, transparent: true, opacity: 0.5, depthWrite: false });
    const s = new THREE.Sprite(mat);
    s.position.copy(pos);
    s.scale.set(scale, scale, 1);
    this.scene.add(s);
    this.smoke.push({ m: s, ttl, max: ttl, grow: scale * 1.5, rise: 2, op0: 0.5 });
  }

  contrail(pos, bright) {
    const mat = new THREE.SpriteMaterial({
      map: this.softTex,
      color: bright ? 0xffce80 : 0xffffff,
      transparent: true,
      opacity: bright ? 0.5 : 0.28,
      depthWrite: false,
      blending: bright ? THREE.AdditiveBlending : THREE.NormalBlending
    });
    const s = new THREE.Sprite(mat);
    s.position.copy(pos);
    const sc = bright ? 5 : 3.5;
    s.scale.set(sc, sc, 1);
    this.scene.add(s);
    this.smoke.push({ m: s, ttl: bright ? 0.5 : 0.9, max: bright ? 0.5 : 0.9, grow: 6, rise: 0, op0: mat.opacity });
  }

  update(dt) {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.m.position.addScaledVector(t.v, dt);
      t.ttl -= dt;
      if (t.ttl <= 0) {
        this.scene.remove(t.m);
        this.tracers.splice(i, 1);
      }
    }
    for (let i = this.booms.length - 1; i >= 0; i--) {
      const b = this.booms[i];
      b.ttl -= dt;
      const k = 1 - Math.max(0, b.ttl) / b.life;
      const s = 1 + k * b.max;
      b.m.scale.set(s, s, s);
      b.m.material.opacity = Math.max(0, b.ttl / b.life);
      if (b.ttl <= 0) {
        this.scene.remove(b.m);
        b.m.material.dispose();
        this.booms.splice(i, 1);
      }
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.ttl -= dt;
      const k = 1 - Math.max(0, r.ttl) / r.max;
      const s = 1 + k * r.grow;
      r.m.scale.set(s, s, s);
      r.m.material.opacity = Math.max(0, 0.7 * (1 - k));
      if (r.ttl <= 0) {
        this.scene.remove(r.m);
        r.m.material.dispose();
        this.rings.splice(i, 1);
      }
    }
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.v.addScaledVector(GRAV, dt);
      d.m.position.addScaledVector(d.v, dt);
      d.m.rotation.x += d.spin.x * dt;
      d.m.rotation.y += d.spin.y * dt;
      d.ttl -= dt;
      if (d.ttl <= 0) {
        this.scene.remove(d.m);
        this.debris.splice(i, 1);
      }
    }
    for (let i = this.smoke.length - 1; i >= 0; i--) {
      const s = this.smoke[i];
      s.ttl -= dt;
      const k = 1 - Math.max(0, s.ttl) / s.max;
      const sc = Math.max(0.1, s.m.scale.x + s.grow * dt);
      s.m.scale.set(sc, sc, 1);
      s.m.material.opacity = Math.max(0, s.op0 * (1 - k));
      s.m.position.y += (s.rise || 0) * dt;
      if (s.ttl <= 0) {
        this.scene.remove(s.m);
        s.m.material.dispose();
        this.smoke.splice(i, 1);
      }
    }
  }
}

function radialTexture(rgbaPrefix, inner) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 31);
  g.addColorStop(0, `${rgbaPrefix}${inner})`);
  g.addColorStop(1, `${rgbaPrefix}0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}
