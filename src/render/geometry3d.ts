import * as THREE from 'three';
import { WORLD_HEIGHT, WORLD_WIDTH, type GearDef, type MetalTone } from '../data/types';
import { WORLD_TO_3D } from './rustMaterial3d';

/**
 * Builds a real extruded 3D gear with involute-style teeth, beveled edges,
 * spoke cutouts (or swept turbine blades), raised hub, rivets, and emissive core.
 */
export function buildGearMesh3D(
  def: GearDef,
  metalMat: THREE.MeshStandardMaterial,
  hubMat: THREE.MeshStandardMaterial,
): {
  group: THREE.Group;
  coreMat: THREE.MeshStandardMaterial;
  ringMesh: THREE.Mesh;
} {
  const group = new THREE.Group();
  const outerR = def.radius * WORLD_TO_3D;
  const rootR = (def.radius - (def.isTurbine ? 13 : 10)) * WORLD_TO_3D;
  const innerRimR = rootR * 0.75;
  const hubR = rootR * 0.31;
  const depth = def.isTurbine ? 0.34 : 0.24;

  // 1. Outer toothed gear ring shape with center hole
  const shape = new THREE.Shape();
  const step = (Math.PI * 2) / def.teeth;
  for (let i = 0; i < def.teeth; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.16;
    const a2 = a0 + step * 0.31;
    const a3 = a0 + step * 0.69;
    const a4 = a0 + step * 0.84;

    if (i === 0) {
      shape.moveTo(Math.cos(a0) * rootR, Math.sin(a0) * rootR);
    } else {
      shape.lineTo(Math.cos(a0) * rootR, Math.sin(a0) * rootR);
    }
    shape.lineTo(Math.cos(a1) * rootR, Math.sin(a1) * rootR);
    shape.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
    shape.lineTo(Math.cos(a3) * outerR, Math.sin(a3) * outerR);
    shape.lineTo(Math.cos(a4) * rootR, Math.sin(a4) * rootR);
  }
  shape.closePath();

  const hole = new THREE.Path();
  hole.absarc(0, 0, innerRimR, 0, Math.PI * 2, true);
  shape.holes.push(hole);

  const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.028,
    bevelSize: 0.022,
    bevelSegments: 2,
    curveSegments: 16,
  });
  extrudeGeo.rotateX(-Math.PI / 2);

  const gearRing = new THREE.Mesh(extrudeGeo, metalMat);
  gearRing.castShadow = true;
  gearRing.receiveShadow = true;
  group.add(gearRing);

  // 2. Spokes or swept 3D turbine blades
  const spokeLen = innerRimR - hubR + 0.04;
  const spokeWidth = Math.max(0.075, outerR * 0.12);
  const spokeHeight = depth * 0.68;
  const spokeGeo = new THREE.BoxGeometry(spokeLen, spokeHeight, spokeWidth);

  for (let i = 0; i < def.spokes; i++) {
    const a = (i / def.spokes) * Math.PI * 2;
    const spoke = new THREE.Mesh(spokeGeo, metalMat);
    const midR = (innerRimR + hubR) * 0.5;
    spoke.position.set(Math.cos(a) * midR, depth * 0.45, Math.sin(a) * midR);
    spoke.rotation.y = -a + (def.isTurbine ? 0.38 : 0);
    if (def.isTurbine) {
      spoke.rotation.x = 0.28; // pitched turbine fan blade!
    }
    spoke.castShadow = true;
    spoke.receiveShadow = true;
    group.add(spoke);
  }

  // 3. Raised center brass hub cylinder
  const hubGeo = new THREE.CylinderGeometry(hubR, hubR * 1.08, depth + 0.1, 20);
  const hub = new THREE.Mesh(hubGeo, hubMat);
  hub.position.y = (depth + 0.1) * 0.5;
  hub.castShadow = true;
  hub.receiveShadow = true;
  group.add(hub);

  // 4. Rim rivets
  const rivetCount = Math.max(6, def.spokes * 2);
  const rivetRingR = (rootR + innerRimR) * 0.5;
  const rivetGeo = new THREE.SphereGeometry(0.032, 8, 6);
  for (let i = 0; i < rivetCount; i++) {
    const a = (i / rivetCount) * Math.PI * 2;
    const riv = new THREE.Mesh(rivetGeo, hubMat);
    riv.position.set(Math.cos(a) * rivetRingR, depth + 0.02, Math.sin(a) * rivetRingR);
    riv.scale.y = 0.55;
    group.add(riv);
  }

  // 5. Glowing energy core inside hub (lights up bright turquoise when powered!)
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0x26201c,
    emissive: 0x000000,
    emissiveIntensity: 0,
    metalness: 0.3,
    roughness: 0.2,
  });
  const coreGeo = new THREE.CylinderGeometry(hubR * 0.46, hubR * 0.46, depth + 0.14, 16);
  const core = new THREE.Mesh(coreGeo, coreMat);
  core.position.y = (depth + 0.14) * 0.5;
  group.add(core);

  // 6. Unlock flash halo ring
  const ringGeo = new THREE.RingGeometry(outerR * 0.96, outerR * 1.08, 36);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x38e8d8,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.position.y = depth + 0.05;
  group.add(ringMesh);

  return { group, coreMat, ringMesh };
}

/**
 * Builds the dark machined steel workbench housing with beveled brass frame & corner bolts.
 */
export function buildChassis3D(
  chassisMat: THREE.MeshStandardMaterial,
  frameMat: THREE.MeshStandardMaterial,
): THREE.Group {
  const group = new THREE.Group();
  const w = WORLD_WIDTH * WORLD_TO_3D;
  const h = WORLD_HEIGHT * WORLD_TO_3D;

  // Main sunken steel floor plate
  const floorGeo = new THREE.BoxGeometry(w, 0.24, h);
  const floor = new THREE.Mesh(floorGeo, chassisMat);
  floor.position.y = -0.12;
  floor.receiveShadow = true;
  group.add(floor);

  // Raised beveled brass outer frame rails
  const railH = 0.32;
  const railW = 0.22;
  const topBotGeo = new THREE.BoxGeometry(w + railW * 2, railH, railW);
  const leftRightGeo = new THREE.BoxGeometry(railW, railH, h);

  const topRail = new THREE.Mesh(topBotGeo, frameMat);
  topRail.position.set(0, railH * 0.35, -h * 0.5 - railW * 0.5);
  const botRail = new THREE.Mesh(topBotGeo, frameMat);
  botRail.position.set(0, railH * 0.35, h * 0.5 + railW * 0.5);
  const leftRail = new THREE.Mesh(leftRightGeo, frameMat);
  leftRail.position.set(-w * 0.5 - railW * 0.5, railH * 0.35, 0);
  const rightRail = new THREE.Mesh(leftRightGeo, frameMat);
  rightRail.position.set(w * 0.5 + railW * 0.5, railH * 0.35, 0);

  for (const r of [topRail, botRail, leftRail, rightRail]) {
    r.castShadow = true;
    r.receiveShadow = true;
    group.add(r);
  }

  return group;
}

/**
 * Builds a 3D hexagonal Seized Valve Bolt that glows hotter as it heats up.
 */
export function buildBolt3D(radiusPx: number): {
  group: THREE.Group;
  bodyMat: THREE.MeshStandardMaterial;
  auraMesh: THREE.Mesh;
} {
  const group = new THREE.Group();
  const r = radiusPx * WORLD_TO_3D * 1.1;

  const hexGeo = new THREE.CylinderGeometry(r, r * 1.08, 0.48, 6);
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x9c2818,
    emissive: 0x6b1408,
    emissiveIntensity: 0.7,
    metalness: 0.65,
    roughness: 0.35,
  });
  const hex = new THREE.Mesh(hexGeo, bodyMat);
  hex.position.y = 0.24;
  hex.castShadow = true;
  group.add(hex);

  // Valve cap ring on top
  const capGeo = new THREE.TorusGeometry(r * 0.68, 0.032, 8, 18);
  capGeo.rotateX(Math.PI / 2);
  const cap = new THREE.Mesh(capGeo, bodyMat);
  cap.position.y = 0.5;
  group.add(cap);

  // Pulsing warning ring on ground
  const auraGeo = new THREE.RingGeometry(r * 1.15, r * 1.65, 24);
  auraGeo.rotateX(-Math.PI / 2);
  const auraMat = new THREE.MeshBasicMaterial({
    color: 0xff5a30,
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const auraMesh = new THREE.Mesh(auraGeo, auraMat);
  auraMesh.position.y = 0.44;
  group.add(auraMesh);

  return { group, bodyMat, auraMesh };
}

/**
 * Builds a cute round 3D brass Polish Bot with spinning wire brush skirt & cyan sensor eye.
 */
export function buildBot3D(): { group: THREE.Group; brushRing: THREE.Mesh } {
  const group = new THREE.Group();

  const domeMat = new THREE.MeshStandardMaterial({
    color: 0xeec058,
    metalness: 0.92,
    roughness: 0.18,
  });
  const domeGeo = new THREE.SphereGeometry(0.16, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62);
  const dome = new THREE.Mesh(domeGeo, domeMat);
  dome.position.y = 0.06;
  dome.castShadow = true;
  group.add(dome);

  // Spinning outer wire brush
  const brushGeo = new THREE.TorusGeometry(0.18, 0.028, 6, 18);
  brushGeo.rotateX(Math.PI / 2);
  const brushMat = new THREE.MeshStandardMaterial({
    color: 0xffe48c,
    emissive: 0x6b4510,
    emissiveIntensity: 0.35,
    metalness: 0.85,
    roughness: 0.35,
  });
  const brushRing = new THREE.Mesh(brushGeo, brushMat);
  brushRing.position.y = 0.05;
  group.add(brushRing);

  // Glowing turquoise optical eye
  const eyeGeo = new THREE.SphereGeometry(0.048, 10, 8);
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x38e8d8,
    emissive: 0x38e8d8,
    emissiveIntensity: 2.2,
    roughness: 0.1,
  });
  const eye = new THREE.Mesh(eyeGeo, eyeMat);
  eye.position.set(0.11, 0.14, 0);
  group.add(eye);

  return { group, brushRing };
}

export function getToneAccentColor(tone: MetalTone): number {
  switch (tone) {
    case 'brass':
      return 0xe6b655;
    case 'copper':
      return 0xc86d3b;
    case 'gold':
      return 0xffd76a;
    case 'steel':
      return 0x9aa8b8;
  }
}
