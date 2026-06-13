// World visuals: gradient sky dome with a sun, procedurally lit island
// terrain, animated water, landmark towers and drifting clouds.
// buildWorld() returns an object with update(dt, camera) for the live bits.

import * as THREE from '/vendor/three.module.js';
import { WORLD, terrainHeight, landmarks } from '/shared/world.js';

const SUN_DIR = new THREE.Vector3(0.55, 0.62, 0.28).normalize();
const HORIZON = new THREE.Color(0xbfddf0);

export function buildWorld(scene) {
  scene.background = HORIZON.clone();
  scene.fog = new THREE.Fog(HORIZON.getHex(), 900, 3800);

  const hemi = new THREE.HemisphereLight(0xdcefff, 0x39432f, 0.85);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff3df, 1.55);
  sun.position.copy(SUN_DIR).multiplyScalar(2500);
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0x88aaff, 0.25);
  rim.position.set(-SUN_DIR.x, 0.3, -SUN_DIR.z).multiplyScalar(2000);
  scene.add(rim);

  const sky = buildSky();
  scene.add(sky);
  scene.add(buildTerrain());

  const water = buildWater();
  scene.add(water);

  for (const m of buildTowers()) scene.add(m);
  const clouds = buildClouds();
  for (const c of clouds) scene.add(c);

  const waterBase = water.geometry.attributes.position.array.slice();

  return {
    update(dt, camera) {
      sky.position.copy(camera.position);
      animateWater(water, waterBase, camera, performance.now() / 1000);
    }
  };
}

// --- sky --------------------------------------------------------------------

function buildSky() {
  const geo = new THREE.SphereGeometry(5000, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(0x2f74c8) },
      bottom: { value: HORIZON.clone() },
      sunDir: { value: SUN_DIR.clone() },
      sunColor: { value: new THREE.Color(0xfff4da) }
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 top; uniform vec3 bottom; uniform vec3 sunDir; uniform vec3 sunColor;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 col = mix(bottom, top, pow(h, 0.65));
        float s = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
        col += sunColor * pow(s, 350.0) * 2.0;   // sun disc
        col += sunColor * pow(s, 6.0) * 0.18;     // glow
        gl_FragColor = vec4(col, 1.0);
      }`
  });
  const dome = new THREE.Mesh(geo, mat);
  dome.renderOrder = -1;
  return dome;
}

// --- terrain ----------------------------------------------------------------

function buildTerrain() {
  const segs = 170;
  const geo = new THREE.PlaneGeometry(WORLD.size, WORLD.size, segs, segs);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = terrainHeight(x, z);
    pos.setY(i, h);

    if (h < WORLD.waterLevel + 1.5) c.setHex(0x6f6244);
    else if (h < 12) c.setHex(0xcdbb7c);
    else if (h < 70) c.setHex(0x4f7e38);
    else if (h < 140) c.setHex(0x726c5d);
    else c.setHex(0xeef3f6);
    const v = ((Math.imul((x * 7919) ^ (z * 104729), 2654435761) >>> 16) % 100) / 1000 - 0.05;
    c.offsetHSL(0, 0, v);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  return new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 })
  );
}

// --- water ------------------------------------------------------------------

function buildWater() {
  const size = 3600;
  const geo = new THREE.PlaneGeometry(size, size, 60, 60);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x1f6493,
    transparent: true,
    opacity: 0.9,
    roughness: 0.25,
    metalness: 0.25,
    flatShading: true
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = WORLD.waterLevel;
  return mesh;
}

function waveAt(x, z, t) {
  return (
    Math.sin(x * 0.018 + t * 1.1) * 0.7 +
    Math.sin(z * 0.024 - t * 1.4) * 0.55 +
    Math.sin((x + z) * 0.011 + t * 0.6) * 0.8
  );
}

function animateWater(mesh, base, camera, t) {
  // keep the water sheet centred under the camera, snapped to the grid so the
  // waves don't appear to swim as we move
  const snap = 60;
  mesh.position.x = Math.round(camera.position.x / snap) * snap;
  mesh.position.z = Math.round(camera.position.z / snap) * snap;
  const pos = mesh.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const wx = base[i * 3] + mesh.position.x;
    const wz = base[i * 3 + 2] + mesh.position.z;
    pos.array[i * 3 + 1] = waveAt(wx, wz, t);
  }
  pos.needsUpdate = true;
  mesh.geometry.computeVertexNormals();
}

// --- towers -----------------------------------------------------------------

function buildTowers() {
  const out = [];
  const mat = new THREE.MeshStandardMaterial({ color: 0x90a0b0, flatShading: true, roughness: 0.8 });
  const top = new THREE.MeshStandardMaterial({ color: 0xc23c2a, flatShading: true });
  for (const t of landmarks()) {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(t.side, t.height, t.side), mat);
    tower.position.set(t.x, t.base + t.height / 2 - 2, t.z);
    out.push(tower);
    const beacon = new THREE.Mesh(new THREE.BoxGeometry(t.side * 0.4, 3, t.side * 0.4), top);
    beacon.position.set(t.x, t.base + t.height + 0.5, t.z);
    out.push(beacon);
  }
  return out;
}

// --- clouds -----------------------------------------------------------------

function buildClouds() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255,255,255,0.92)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  const out = [];
  for (let i = 0; i < 22; i++) {
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0.6, depthWrite: false });
    const s = new THREE.Sprite(mat);
    const a = (i / 22) * Math.PI * 2;
    const r = 500 + ((i * 271) % 1700);
    s.position.set(Math.cos(a) * r, 380 + ((i * 97) % 260), Math.sin(a) * r);
    const sc = 240 + ((i * 131) % 280);
    s.scale.set(sc, sc * 0.42, 1);
    out.push(s);
  }
  return out;
}
