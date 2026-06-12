// Island terrain, water, sky, clouds and landmark towers.

import * as THREE from '/vendor/three.module.js';
import { WORLD, terrainHeight, landmarks } from '/shared/world.js';

export function buildWorld(scene) {
  scene.background = new THREE.Color(0x9cc8e8);
  scene.fog = new THREE.Fog(0x9cc8e8, 700, 3600);

  const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x3a4a3a, 0.9);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff2dd, 1.4);
  sun.position.set(1500, 1800, 600);
  scene.add(sun);

  scene.add(buildTerrain());
  scene.add(buildWater());
  for (const m of buildTowers()) scene.add(m);
  for (const c of buildClouds()) scene.add(c);
}

function buildTerrain() {
  const segs = 150;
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

    if (h < WORLD.waterLevel + 1.5) c.setHex(0x7a6a4a); // seabed
    else if (h < 12) c.setHex(0xc9b87a); // sand
    else if (h < 70) c.setHex(0x4d7a3a); // grass
    else if (h < 140) c.setHex(0x6e6a5e); // rock
    else c.setHex(0xe8eef2); // snow
    // slight deterministic variation so facets read better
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
    new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 })
  );
}

function buildWater() {
  const geo = new THREE.PlaneGeometry(WORLD.size * 2.2, WORLD.size * 2.2);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x1d5d8a,
    transparent: true,
    opacity: 0.88,
    roughness: 0.35,
    metalness: 0.1
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = WORLD.waterLevel;
  return mesh;
}

function buildTowers() {
  const out = [];
  const mat = new THREE.MeshStandardMaterial({ color: 0x8d9aa8, flatShading: true });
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

function buildClouds() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255,255,255,0.85)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  const out = [];
  for (let i = 0; i < 18; i++) {
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0.55, depthWrite: false });
    const s = new THREE.Sprite(mat);
    const a = (i / 18) * Math.PI * 2;
    const r = 600 + ((i * 271) % 1500);
    s.position.set(Math.cos(a) * r, 420 + ((i * 97) % 220), Math.sin(a) * r);
    const sc = 260 + ((i * 131) % 240);
    s.scale.set(sc, sc * 0.45, 1);
    out.push(s);
  }
  return out;
}
