// Headless smoke test: two fake clients join, one parks itself in front of
// the other and fires the machine gun; we assert that the server registers
// hits and eventually a kill. Run with the server already listening:
//   npm start &  then  npm run smoke
import WebSocket from 'ws';

const URL = `ws://localhost:${process.env.PORT || 8080}`;
const deadline = setTimeout(() => {
  console.error('SMOKE FAIL: timed out waiting for hit + kill events');
  process.exit(1);
}, 15000);

function client(name) {
  const ws = new WebSocket(URL);
  const c = { ws, id: null, name, snaps: 0, onSnap: null };
  ws.on('open', () => ws.send(JSON.stringify({ t: 'join', name })));
  ws.on('message', (raw) => {
    const msg = JSON.parse(raw);
    if (msg.t === 'welcome') c.id = msg.id;
    if (msg.t === 'snap') {
      c.snaps++;
      c.onSnap && c.onSnap(msg);
    }
  });
  return c;
}

const target = client('Mål');
const shooter = client('Skytt');

let gotHit = false;
let gotKill = false;

// Park both ships in fixed spots high above the island, shooter aiming at target.
const targetPos = { x: 300, y: 500, z: 0 };
const shooterPos = { x: 300, y: 500, z: 300 };
const aim = { x: 0, y: 0, z: -1 }; // from shooter toward target

const pump = setInterval(() => {
  if (target.id) {
    target.ws.send(
      JSON.stringify({ t: 'state', p: targetPos, q: [0, 0, 0, 1], v: { x: 0, y: 0, z: 0 }, mode: 'hover' })
    );
  }
  if (shooter.id) {
    shooter.ws.send(
      JSON.stringify({ t: 'state', p: shooterPos, q: [0, 0, 0, 1], v: { x: 0, y: 0, z: 0 }, mode: 'hover' })
    );
    shooter.ws.send(JSON.stringify({ t: 'mg', on: true, aim }));
  }
}, 50);

shooter.onSnap = (snap) => {
  for (const ev of snap.events) {
    if (ev.e === 'hit' && ev.shooter === shooter.id && ev.target === target.id) gotHit = true;
    if (ev.e === 'kill' && ev.killer === shooter.id && ev.victim === target.id) gotKill = true;
  }
  if (gotHit && gotKill) {
    const me = snap.players.find((p) => p.id === shooter.id);
    if (!me || me.score < 1) {
      console.error('SMOKE FAIL: kill registered but score not incremented');
      process.exit(1);
    }
    if (snap.players.length < 5) {
      console.error(`SMOKE FAIL: expected 2 humans + 3 bots in snapshot, got ${snap.players.length}`);
      process.exit(1);
    }
    console.log('SMOKE PASS: join, snapshots, mg hits, kill and scoring all work');
    clearTimeout(deadline);
    clearInterval(pump);
    target.ws.close();
    shooter.ws.close();
    process.exit(0);
  }
};
