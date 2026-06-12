// Shared world definition used by both the server simulation and the client
// renderer. Must stay free of Node- and browser-specific APIs so it can be
// imported from either side.

export const WORLD = {
  size: 4000,
  waterLevel: 2,
  maxHeight: 230,
  ceiling: 900,
  boundary: 2400, // soft play-area radius; outside this you are pushed back
  respawnDelay: 4,
  spawnProtect: 3,
  ship: {
    hp: 100,
    radius: 7,
    minSpeed: 28,
    maxSpeed: 115,
    boostSpeed: 165,
    hoverSpeed: 46,
    hoverClimb: 32
  },
  mg: { damage: 6, speed: 620, ttl: 1.5, rate: 9 },
  missile: {
    damage: 48,
    splash: 26,
    speed: 175,
    turnRate: 2.3,
    ttl: 7,
    reload: 4.5,
    lockTime: 0.9,
    lockRange: 1400,
    lockAngle: 0.15
  }
};

// --- deterministic terrain noise -----------------------------------------

function hash2(ix, iz) {
  let n = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n ^= n >>> 16;
  return (n >>> 0) / 4294967296;
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

function valueNoise(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smooth(x - ix);
  const fz = smooth(z - iz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

function fbm(x, z, octaves) {
  let amp = 1;
  let freq = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x * freq, z * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

// Height of the island terrain at world position (x, z). Negative values are
// sea floor; the water surface sits at WORLD.waterLevel.
export function terrainHeight(x, z) {
  const r = Math.hypot(x, z) / (WORLD.size * 0.5);
  const falloff = Math.max(0, 1 - Math.pow(r, 2.4));
  const base = fbm(x * 0.0011 + 7.3, z * 0.0011 - 3.1, 4);
  const ridges = Math.pow(fbm(x * 0.0035 + 19.7, z * 0.0035 + 11.2, 3), 2) * 0.55;
  let h = (Math.pow(base, 1.5) * 1.15 + ridges * base) * WORLD.maxHeight;
  h = h * falloff - 18 * (1 - falloff);
  return h;
}

// Ground level a ship may not fly below at (x, z).
export function groundLevel(x, z) {
  return Math.max(terrainHeight(x, z), WORLD.waterLevel);
}

export function spawnPoint(i) {
  const a = ((i % 10) / 10) * Math.PI * 2 + 0.3;
  const r = 1100 + ((i * 137) % 500);
  return {
    x: Math.cos(a) * r,
    y: 170 + ((i * 53) % 60),
    z: Math.sin(a) * r,
    yaw: a + Math.PI / 2
  };
}

// Deterministic landmark towers, shared so future gameplay can collide with
// them; today they are rendered by the client only.
export function landmarks() {
  const out = [];
  for (let i = 0; i < 40 && out.length < 14; i++) {
    const x = (hash2(i * 7 + 1, 91) - 0.5) * WORLD.size * 0.7;
    const z = (hash2(i * 7 + 3, 57) - 0.5) * WORLD.size * 0.7;
    const h = terrainHeight(x, z);
    if (h > 20 && h < 120) {
      out.push({ x, z, base: h, height: 24 + hash2(i, 5) * 40, side: 8 + hash2(i, 9) * 8 });
    }
  }
  return out;
}

// --- minimal vector / quaternion helpers (used by server-side bots and
// projectiles; the client uses three.js instead) ---------------------------

export const v3 = {
  add: (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }),
  sub: (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }),
  scale: (a, s) => ({ x: a.x * s, y: a.y * s, z: a.z * s }),
  dot: (a, b) => a.x * b.x + a.y * b.y + a.z * b.z,
  cross: (a, b) => ({
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x
  }),
  len: (a) => Math.hypot(a.x, a.y, a.z),
  dist: (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z),
  norm: (a) => {
    const l = Math.hypot(a.x, a.y, a.z) || 1;
    return { x: a.x / l, y: a.y / l, z: a.z / l };
  }
};

// Quaternion [x, y, z, w] from yaw/pitch/roll, matching THREE.Euler order
// 'YXZ' (yaw around Y, then pitch around X, then roll around Z).
export function eulerToQuat(yaw, pitch, roll) {
  const c1 = Math.cos(pitch / 2);
  const s1 = Math.sin(pitch / 2);
  const c2 = Math.cos(yaw / 2);
  const s2 = Math.sin(yaw / 2);
  const c3 = Math.cos(roll / 2);
  const s3 = Math.sin(roll / 2);
  return [
    s1 * c2 * c3 + c1 * s2 * s3,
    c1 * s2 * c3 - s1 * c2 * s3,
    c1 * c2 * s3 - s1 * s2 * c3,
    c1 * c2 * c3 + s1 * s2 * s3
  ];
}

export function rotateVecByQuat(v, q) {
  const qv = { x: q[0], y: q[1], z: q[2] };
  const t = v3.scale(v3.cross(qv, v), 2);
  return v3.add(v3.add(v, v3.scale(t, q[3])), v3.cross(qv, t));
}

// Rotate unit vector `cur` toward unit vector `des` by at most `maxAngle`.
export function steerToward(cur, des, maxAngle) {
  const d = Math.min(1, Math.max(-1, v3.dot(cur, des)));
  const ang = Math.acos(d);
  if (ang < 1e-4 || ang <= maxAngle) return des;
  if (ang > Math.PI - 1e-3) {
    // opposite directions: pick any perpendicular nudge
    const perp = Math.abs(cur.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
    const side = v3.norm(v3.cross(cur, perp));
    return v3.norm(v3.add(cur, v3.scale(side, maxAngle)));
  }
  const t = maxAngle / ang;
  const sa = Math.sin(ang);
  const a = Math.sin((1 - t) * ang) / sa;
  const b = Math.sin(t * ang) / sa;
  return v3.norm(v3.add(v3.scale(cur, a), v3.scale(des, b)));
}

// Forward unit vector of a ship facing local -Z, rotated by quat q.
export function forwardOf(q) {
  return rotateVecByQuat({ x: 0, y: 0, z: -1 }, q);
}
