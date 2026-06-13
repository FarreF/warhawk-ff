// Unifies keyboard+mouse, gamepad and touch into a single per-frame control
// snapshot consumed by the flight model. Look deltas are returned already in
// radians so sensitivity lives in one place.

import { Gamepad } from './gamepad.js';

const MOUSE_SENS = 0.0022;
const GP_LOOK = 2.3; // rad/s at full right-stick deflection

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export class Controls {
  constructor(input, touch) {
    this.input = input;
    this.touch = touch;
    this.gamepad = new Gamepad();
    this.prevMissile = false;
    this.prevMode = false;
  }

  sample(dt) {
    const input = this.input;
    const gp = this.gamepad.poll();
    const tc = this.touch && this.touch.enabled ? this.touch.state : null;

    const m = input.consumeMouse();
    let yawD = -m.x * MOUSE_SENS;
    let pitchD = -m.y * MOUSE_SENS;

    let roll = 0;
    let moveX = 0;
    let moveZ = 0;
    let throttle = 0;
    let vertical = 0;
    let boost = false;
    let fire = false;

    // keyboard
    if (input.down('KeyA')) {
      roll += 1;
      moveX -= 1;
    }
    if (input.down('KeyD')) {
      roll -= 1;
      moveX += 1;
    }
    if (input.down('KeyW')) {
      throttle += 1;
      moveZ -= 1;
    }
    if (input.down('KeyS')) {
      throttle -= 1;
      moveZ += 1;
    }
    if (input.down('Space')) vertical += 1;
    if (input.down('KeyC')) vertical -= 1;
    if (input.down('ShiftLeft') || input.down('ShiftRight')) boost = true;
    if (input.mouseLeft) fire = true;

    // gamepad
    if (gp.connected) {
      yawD += -gp.rx * GP_LOOK * dt;
      pitchD += -gp.ry * GP_LOOK * dt;
      roll += -gp.lx;
      moveX += gp.lx;
      moveZ += gp.ly;
      throttle += gp.throttle;
      vertical += gp.vertical;
      boost = boost || gp.boost;
      fire = fire || gp.fire;
    }

    // touch
    if (tc) {
      yawD += -tc.lookX * MOUSE_SENS;
      pitchD += -tc.lookY * MOUSE_SENS;
      tc.lookX = 0;
      tc.lookY = 0;
      roll += tc.roll;
      moveX += tc.moveX;
      moveZ += tc.moveZ;
      throttle += tc.throttle;
      vertical += tc.vertical;
      boost = boost || tc.boost;
      fire = fire || tc.fire;
    }

    // one-shot edges (keyboard E/F handled in main via consumeToggles)
    let missile = false;
    let modeToggle = false;
    if (gp.connected) {
      if (gp.missile && !this.prevMissile) missile = true;
      if (gp.mode && !this.prevMode) modeToggle = true;
      this.prevMissile = gp.missile;
      this.prevMode = gp.mode;
    }
    if (tc) {
      if (tc.missilePressed) {
        missile = true;
        tc.missilePressed = false;
      }
      if (tc.modePressed) {
        modeToggle = true;
        tc.modePressed = false;
      }
    }

    const active = input.locked || gp.connected || (tc && tc.active);

    return {
      yawD,
      pitchD,
      roll: clamp(roll, -1, 1),
      moveX: clamp(moveX, -1, 1),
      moveZ: clamp(moveZ, -1, 1),
      throttle: clamp(throttle, -1, 1),
      vertical: clamp(vertical, -1, 1),
      boost,
      fire,
      missile,
      modeToggle,
      active
    };
  }
}
