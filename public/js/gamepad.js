// Gamepad polling, normalized into the same control fields the keyboard and
// touch layers produce. Standard mapping (Xbox-style) assumed.

const DEAD = 0.16;

function dz(v) {
  return Math.abs(v) < DEAD ? 0 : (v - Math.sign(v) * DEAD) / (1 - DEAD);
}

export class Gamepad {
  poll() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let gp = null;
    for (const p of pads) {
      if (p && p.connected) {
        gp = p;
        break;
      }
    }
    if (!gp) return { connected: false };

    const ax = gp.axes;
    const btn = (i) => (gp.buttons[i] ? gp.buttons[i].value > 0.4 || gp.buttons[i].pressed : false);
    const rt = gp.buttons[7] ? gp.buttons[7].value : 0;
    const lt = gp.buttons[6] ? gp.buttons[6].value : 0;

    return {
      connected: true,
      lx: dz(ax[0] || 0),
      ly: dz(ax[1] || 0),
      rx: dz(ax[2] || 0),
      ry: dz(ax[3] || 0),
      throttle: -dz(ax[1] || 0), // left stick up = throttle up
      vertical: (btn(5) ? 1 : 0) - (btn(4) ? 1 : 0), // RB up / LB down
      boost: lt > 0.4,
      fire: rt > 0.4 || btn(0), // right trigger or A
      missile: btn(1) || btn(7), // B (or also right trigger as backup)
      mode: btn(2) || btn(3) // X / Y toggles flight/hover
    };
  }
}
