// Local player flight model: arcade flight mode + Warhawk-style hover mode.

import * as THREE from '/vendor/three.module.js';
import { WORLD, groundLevel } from '/shared/world.js';

const MOUSE_SENS = 0.0022;
const ROLL_RATE = 2.4;

const _fwd = new THREE.Vector3();
const _want = new THREE.Vector3();
const _local = new THREE.Vector3();
const _dq = new THREE.Quaternion();
const _e = new THREE.Euler();

export class LocalShip {
  constructor() {
    this.pos = new THREE.Vector3(0, 200, 0);
    this.quat = new THREE.Quaternion();
    this.vel = new THREE.Vector3();
    this.mode = 'flight';
    this.throttle = 0.55;
    this.boost = false;
    this.alive = false;
    this.outOfBounds = false;
  }

  reset(p, yaw) {
    this.pos.set(p.x, p.y, p.z);
    this.quat.setFromEuler(_e.set(0, yaw, 0, 'YXZ'));
    this.vel.set(0, 0, -60).applyQuaternion(this.quat);
    this.mode = 'flight';
    this.throttle = 0.55;
    this.alive = true;
  }

  forward(out) {
    return out.set(0, 0, -1).applyQuaternion(this.quat);
  }

  get speed() {
    return this.vel.length();
  }

  toggleMode() {
    this.mode = this.mode === 'flight' ? 'hover' : 'flight';
    if (this.mode === 'flight') this.throttle = Math.max(this.throttle, 0.45);
  }

  // Returns 'crash' if the ship hit terrain/water this frame.
  update(dt, input) {
    if (!this.alive) return null;
    const mouse = input.consumeMouse();
    const pitchD = -mouse.y * MOUSE_SENS;
    const yawD = -mouse.x * MOUSE_SENS;

    if (this.mode === 'flight') {
      let rollD = 0;
      if (input.down('KeyA')) rollD += ROLL_RATE * dt;
      if (input.down('KeyD')) rollD -= ROLL_RATE * dt;
      _dq.setFromEuler(_e.set(pitchD, yawD, rollD, 'YXZ'));
      this.quat.multiply(_dq).normalize();

      if (input.down('KeyW')) this.throttle = Math.min(1, this.throttle + dt * 0.8);
      if (input.down('KeyS')) this.throttle = Math.max(0, this.throttle - dt * 0.8);
      this.boost = input.down('ShiftLeft') || input.down('ShiftRight');

      const { minSpeed, maxSpeed, boostSpeed } = WORLD.ship;
      let target = minSpeed + (maxSpeed - minSpeed) * this.throttle;
      if (this.boost) target = boostSpeed;
      this.forward(_fwd);
      _want.copy(_fwd).multiplyScalar(target);
      this.vel.lerp(_want, 1 - Math.exp(-dt * 3));
    } else {
      // hover: free yaw/pitch aim, auto-level roll, strafing movement
      _dq.setFromEuler(_e.set(pitchD, yawD, 0, 'YXZ'));
      this.quat.multiply(_dq).normalize();
      _e.setFromQuaternion(this.quat, 'YXZ');
      _e.z *= Math.exp(-dt * 6); // roll decays to level
      _e.x = THREE.MathUtils.clamp(_e.x, -1.2, 1.2);
      this.quat.setFromEuler(_e);

      _local.set(0, 0, 0);
      if (input.down('KeyW')) _local.z -= 1;
      if (input.down('KeyS')) _local.z += 1;
      if (input.down('KeyA')) _local.x -= 1;
      if (input.down('KeyD')) _local.x += 1;
      if (_local.lengthSq() > 0) _local.normalize().multiplyScalar(WORLD.ship.hoverSpeed);
      _local.applyQuaternion(this.quat);
      if (input.down('Space')) _local.y += WORLD.ship.hoverClimb;
      if (input.down('KeyC')) _local.y -= WORLD.ship.hoverClimb;
      this.vel.lerp(_local, 1 - Math.exp(-dt * 4));
      this.boost = false;
    }

    this.pos.addScaledVector(this.vel, dt);

    // ceiling + soft boundary
    if (this.pos.y > WORLD.ceiling) {
      this.pos.y = WORLD.ceiling;
      this.vel.y = Math.min(0, this.vel.y);
    }
    const d = Math.hypot(this.pos.x, this.pos.z);
    this.outOfBounds = d > WORLD.boundary;
    if (this.outOfBounds) {
      const push = (d - WORLD.boundary) * 0.4 * dt;
      this.pos.x -= (this.pos.x / d) * push * 10;
      this.pos.z -= (this.pos.z / d) * push * 10;
    }

    // terrain / water collision
    if (this.pos.y < groundLevel(this.pos.x, this.pos.z) + 2.5) {
      this.alive = false;
      return 'crash';
    }
    return null;
  }
}
