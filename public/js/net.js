// Thin WebSocket wrapper around the game protocol.

export class Net {
  constructor() {
    this.ws = null;
    this.id = null;
    this.onWelcome = null;
    this.onSnapshot = null;
    this.onClose = null;
  }

  connect(name) {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    this.ws = new WebSocket(`${proto}//${location.host}`);
    this.ws.onopen = () => this.send({ t: 'join', name });
    this.ws.onmessage = (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (msg.t === 'welcome') {
        this.id = msg.id;
        this.onWelcome && this.onWelcome(msg);
      } else if (msg.t === 'snap') {
        this.onSnapshot && this.onSnapshot(msg);
      }
    };
    this.ws.onclose = () => this.onClose && this.onClose();
    this.ws.onerror = () => {};
  }

  send(obj) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(obj));
  }

  sendState(ship) {
    const r = (n) => Math.round(n * 100) / 100;
    this.send({
      t: 'state',
      p: { x: r(ship.pos.x), y: r(ship.pos.y), z: r(ship.pos.z) },
      q: [r(ship.quat.x), r(ship.quat.y), r(ship.quat.z), r(ship.quat.w)],
      v: { x: r(ship.vel.x), y: r(ship.vel.y), z: r(ship.vel.z) },
      mode: ship.mode
    });
  }
}
