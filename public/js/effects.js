// Pooled visual effects: tracers, explosions and missile smoke.

import * as THREE from '/vendor/three.module.js';

const _q = new THREE.Quaternion();
const _zNeg = new THREE.Vector3(0, 0, -1);

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.tracers = [];
    this.booms = [];
    this.smoke = [];

    this.tracerGeo = new THREE.BoxGeometry(0.18, 0.18, 5);
    this.tracerMat = new THREE.MeshBasicMaterial({ color: 0xffe08a });
    this.boomGeo = new THREE.SphereGeometry(1, 10, 8);

    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, 'rgba(200,200,200,0.7)');
    grad.addColorStop(1, 'rgba(200,200,200,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    this.smokeTex = new THREE.CanvasTexture(canvas);
  }

  tracer(pos, dir, speed) {
    const m = new THREE.Mesh(this.tracerGeo, this.tracerMat);
    m.position.copy(pos);
    m.quaternion.copy(_q.setFromUnitVectors(_zNeg, dir));
    this.scene.add(m);
    this.tracers.push({ m, v: dir.clone().multiplyScalar(speed), ttl: 1.2 });
  }

  explosion(pos, big) {
    const core = new THREE.Mesh(
      this.boomGeo,
      new THREE.MeshBasicMaterial({ color: 0xffa53c, transparent: true, opacity: 0.95 })
    );
    core.position.copy(pos);
    this.scene.add(core);
    this.booms.push({ m: core, ttl: 0.6, max: big ? 26 : 13 });

    const flash = new THREE.Mesh(
      this.boomGeo,
      new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0.9 })
    );
    flash.position.copy(pos);
    this.scene.add(flash);
    this.booms.push({ m: flash, ttl: 0.25, max: big ? 14 : 7 });
  }

  puff(pos, scale = 3, ttl = 1.4) {
    const mat = new THREE.SpriteMaterial({
      map: this.smokeTex,
      transparent: true,
      opacity: 0.5,
      depthWrite: false
    });
    const s = new THREE.Sprite(mat);
    s.position.copy(pos);
    s.scale.set(scale, scale, 1);
    this.scene.add(s);
    this.smoke.push({ m: s, ttl, max: ttl, grow: scale * 1.5 });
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
      const k = 1 - Math.max(0, b.ttl) / 0.6;
      const s = 1 + k * b.max;
      b.m.scale.set(s, s, s);
      b.m.material.opacity = Math.max(0, b.ttl * 1.6);
      if (b.ttl <= 0) {
        this.scene.remove(b.m);
        b.m.material.dispose();
        this.booms.splice(i, 1);
      }
    }
    for (let i = this.smoke.length - 1; i >= 0; i--) {
      const s = this.smoke[i];
      s.ttl -= dt;
      const k = 1 - Math.max(0, s.ttl) / s.max;
      const sc = s.m.scale.x + s.grow * dt;
      s.m.scale.set(sc, sc, 1);
      s.m.material.opacity = 0.5 * (1 - k);
      s.m.position.y += dt * 2;
      if (s.ttl <= 0) {
        this.scene.remove(s.m);
        s.m.material.dispose();
        this.smoke.splice(i, 1);
      }
    }
  }
}
