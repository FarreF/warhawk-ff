// On-screen touch controls for mobile: a left virtual stick (roll/strafe +
// throttle), a right drag area for looking/aiming, and action buttons.
// Builds its own DOM and only activates on touch-capable devices.

export class Touch {
  constructor() {
    this.enabled = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    this.state = {
      active: false,
      lookX: 0,
      lookY: 0,
      roll: 0,
      moveX: 0,
      moveZ: 0,
      throttle: 0,
      vertical: 0,
      boost: false,
      fire: false,
      missilePressed: false,
      modePressed: false
    };
    if (!this.enabled) return;
    document.body.classList.add('touch');
    this._build();
  }

  _build() {
    const wrap = document.createElement('div');
    wrap.id = 'touchui';
    wrap.innerHTML = `
      <div id="tstick"><div id="tknob"></div></div>
      <div id="tbuttons">
        <button class="tbtn" data-act="up">▲</button>
        <button class="tbtn" data-act="down">▼</button>
        <button class="tbtn tboost" data-act="boost">BOOST</button>
        <button class="tbtn tmode" data-act="mode">LÄGE</button>
        <button class="tbtn tmissile" data-act="missile">🚀</button>
        <button class="tbtn tfire" data-act="fire">🔫</button>
      </div>`;
    document.body.appendChild(wrap);

    const s = this.state;
    const stick = wrap.querySelector('#tstick');
    const knob = wrap.querySelector('#tknob');
    let stickId = null;
    let cx = 0;
    let cy = 0;
    const R = 55;

    const stickStart = (e) => {
      const t = e.changedTouches[0];
      stickId = t.identifier;
      const r = stick.getBoundingClientRect();
      cx = r.left + r.width / 2;
      cy = r.top + r.height / 2;
      s.active = true;
      e.preventDefault();
    };
    const stickMove = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier !== stickId) continue;
        let dx = t.clientX - cx;
        let dy = t.clientY - cy;
        const len = Math.hypot(dx, dy) || 1;
        const k = Math.min(1, len / R);
        dx = (dx / len) * k;
        dy = (dy / len) * k;
        knob.style.transform = `translate(${dx * R}px, ${dy * R}px)`;
        s.roll = dx;
        s.moveX = dx;
        s.moveZ = dy; // down = backward
        s.throttle = -dy; // up = throttle up
      }
      e.preventDefault();
    };
    const stickEnd = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier !== stickId) continue;
        stickId = null;
        knob.style.transform = 'translate(0,0)';
        s.roll = s.moveX = s.moveZ = s.throttle = 0;
      }
    };
    stick.addEventListener('touchstart', stickStart, { passive: false });
    stick.addEventListener('touchmove', stickMove, { passive: false });
    stick.addEventListener('touchend', stickEnd);
    stick.addEventListener('touchcancel', stickEnd);

    // right-half drag = look
    let lookId = null;
    let lx = 0;
    let ly = 0;
    const onLookStart = (e) => {
      for (const t of e.changedTouches) {
        if (lookId !== null) continue;
        if (t.clientX < innerWidth * 0.45) continue; // left side is the stick
        if (t.target.closest && t.target.closest('.tbtn')) continue;
        lookId = t.identifier;
        lx = t.clientX;
        ly = t.clientY;
        s.active = true;
      }
    };
    const onLookMove = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier !== lookId) continue;
        s.lookX += (t.clientX - lx) * 1.4;
        s.lookY += (t.clientY - ly) * 1.4;
        lx = t.clientX;
        ly = t.clientY;
        e.preventDefault();
      }
    };
    const onLookEnd = (e) => {
      for (const t of e.changedTouches) if (t.identifier === lookId) lookId = null;
    };
    window.addEventListener('touchstart', onLookStart, { passive: false });
    window.addEventListener('touchmove', onLookMove, { passive: false });
    window.addEventListener('touchend', onLookEnd);
    window.addEventListener('touchcancel', onLookEnd);

    // action buttons
    for (const b of wrap.querySelectorAll('.tbtn')) {
      const act = b.dataset.act;
      b.addEventListener('touchstart', (e) => {
        e.preventDefault();
        e.stopPropagation();
        s.active = true;
        if (act === 'fire') s.fire = true;
        else if (act === 'boost') s.boost = true;
        else if (act === 'up') s.vertical = 1;
        else if (act === 'down') s.vertical = -1;
        else if (act === 'missile') s.missilePressed = true;
        else if (act === 'mode') s.modePressed = true;
        b.classList.add('held');
      }, { passive: false });
      const release = () => {
        if (act === 'fire') s.fire = false;
        else if (act === 'boost') s.boost = false;
        else if (act === 'up' || act === 'down') s.vertical = 0;
        b.classList.remove('held');
      };
      b.addEventListener('touchend', release);
      b.addEventListener('touchcancel', release);
    }
  }
}
