// Stylized low-poly warhawk fighter built from primitives. Nose points -Z.

import * as THREE from '/vendor/three.module.js';

const PALETTE = [0xc8542e, 0x3a7bd5, 0x46a758, 0xb6932a, 0x8a4fc8, 0x2ab6a3, 0xd5589a, 0x7a8896];

export function shipColor(id) {
  return PALETTE[id % PALETTE.length];
}

export function makeShipMesh(id) {
  const color = shipColor(id);
  const g = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.6 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a3340, flatShading: true, roughness: 0.7 });
  const glow = new THREE.MeshBasicMaterial({ color: 0xffa53c });

  const fuselage = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.7, 9), body);
  g.add(fuselage);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(1.15, 3.4, 6), body);
  nose.rotation.x = -Math.PI / 2;
  nose.position.z = -6.1;
  g.add(nose);

  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.85, 8, 6), dark);
  canopy.scale.set(1, 0.7, 1.8);
  canopy.position.set(0, 0.95, -2.2);
  g.add(canopy);

  const wing = new THREE.Mesh(new THREE.BoxGeometry(12.5, 0.28, 3.4), body);
  wing.position.set(0, 0, 0.6);
  wing.rotation.z = 0.04;
  g.add(wing);

  for (const side of [-1, 1]) {
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.5, 2.4), dark);
    tip.position.set(side * 6.2, 0.5, 0.8);
    g.add(tip);

    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.2, 2.2), body);
    fin.position.set(side * 1.4, 1.2, 3.8);
    fin.rotation.x = -0.25;
    g.add(fin);

    const gun = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.2, 5), dark);
    gun.rotation.x = Math.PI / 2;
    gun.position.set(side * 3.4, -0.2, -1.6);
    g.add(gun);
  }

  const engine = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 1.6, 8), dark);
  engine.rotation.x = Math.PI / 2;
  engine.position.z = 5.0;
  g.add(engine);

  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.7, 2.2, 8), glow);
  flame.rotation.x = -Math.PI / 2;
  flame.position.z = 6.6;
  flame.name = 'flame';
  g.add(flame);

  return g;
}

export function makeMissileMesh() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.35, 0.35, 2.6, 6),
    new THREE.MeshStandardMaterial({ color: 0xcfd6dd, flatShading: true })
  );
  body.rotation.x = Math.PI / 2;
  g.add(body);
  const tipM = new THREE.Mesh(
    new THREE.ConeGeometry(0.35, 0.9, 6),
    new THREE.MeshStandardMaterial({ color: 0xb03030, flatShading: true })
  );
  tipM.rotation.x = -Math.PI / 2;
  tipM.position.z = -1.7;
  g.add(tipM);
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.45, 1.8, 6),
    new THREE.MeshBasicMaterial({ color: 0xffc04a })
  );
  flame.rotation.x = -Math.PI / 2;
  flame.position.z = 2.2;
  g.add(flame);
  return g;
}

// Spin engine flame slightly for life; called per frame with ship speed.
export function animateShip(group, speed, dt) {
  const flame = group.getObjectByName('flame');
  if (flame) {
    const s = 0.6 + Math.min(1.6, speed / 100) + Math.random() * 0.15;
    flame.scale.set(1, s, 1);
  }
}
