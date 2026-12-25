import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  WORLD_HEIGHT,
  WORLD_WIDTH,
  type MetalTone,
  type Particle,
  type PolishBot,
  type ShavingPickup,
} from '../data/types';
import type { DirtGrid } from '../sim/dirtGrid';
import type { MechanismSim } from '../sim/mechanism';
import {
  buildBolt3D,
  buildBot3D,
  buildChassis3D,
  buildGearMesh3D,
} from './geometry3d';
import {
  createMetalMaterialSet,
  createRustCoatedMaterial,
  DirtTextureBridge,
  point3DToWorld,
  WORLD_TO_3D,
  worldTo3D,
} from './rustMaterial3d';

interface GearVisual {
  group: THREE.Group;
  coreMat: THREE.MeshStandardMaterial;
  ringMesh: THREE.Mesh;
}

interface BoltVisual {
  group: THREE.Group;
  bodyMat: THREE.MeshStandardMaterial;
  auraMesh: THREE.Mesh;
}

interface ConduitVisual {
  coreMat: THREE.MeshStandardMaterial;
}

interface PistonVisual {
  rod: THREE.Mesh;
  slitMat: THREE.MeshStandardMaterial;
  baseX: number;
  stroke: number;
  linkedGear: string;
}

interface GaugeVisual {
  needle: THREE.Group;
  linkedGear: string;
  baseX: number;
}

const MAX_SPARKS = 260;
const MAX_CHUNKS = 220;
const MAX_STEAM = 160;
const MAX_SHAVINGS = 100;

export class Scene3DRenderer {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private dirtBridge: DirtTextureBridge;
  private metalMats: Record<MetalTone, THREE.MeshStandardMaterial>;
  private chassisMat: THREE.MeshStandardMaterial;
  private frameMat: THREE.MeshStandardMaterial;

  private sectorGroup = new THREE.Group();
  private gearVisuals = new Map<string, GearVisual>();
  private boltVisuals = new Map<string, BoltVisual>();
  private conduitVisuals: ConduitVisual[] = [];
  private pistonVisuals: PistonVisual[] = [];
  private gaugeVisuals: GaugeVisual[] = [];

  private botGroup = new THREE.Group();
  private botVisuals: Array<{ group: THREE.Group; brushRing: THREE.Mesh }> = [];

  // Dynamic lights
  private cursorLight: THREE.PointLight;
  private burstLight: THREE.PointLight;
  private burstLightDecay = 0;

  // Instanced VFX meshes
  private sparkInst: THREE.InstancedMesh;
  private chunkInst: THREE.InstancedMesh;
  private steamInst: THREE.InstancedMesh;
  private shavingInst: THREE.InstancedMesh;
  private ringGroup = new THREE.Group();
  private ringPool: THREE.Mesh[] = [];

  // Reusable math objects
  private dummy = new THREE.Object3D();
  private tmpColor = new THREE.Color();
  private raycaster = new THREE.Raycaster();
  private workPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.26);
  private rayHit = new THREE.Vector3();
  private ndc = new THREE.Vector2();

  // Camera base framing (~23 deg workbench diorama tilt!)
  private baseCamPos = new THREE.Vector3(0, 12.6, 5.25);
  private baseLookAt = new THREE.Vector3(0, 0, 0.22);
  private viewW = 1;
  private viewH = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x090706);
    this.scene.fog = new THREE.FogExp2(0x090706, 0.024);

    this.camera = new THREE.PerspectiveCamera(35, 16 / 9, 0.5, 60);
    this.camera.position.copy(this.baseCamPos);
    this.camera.lookAt(this.baseLookAt);

    // Rich procedural studio PBR reflections for gleaming brass & copper (moody contrast!)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.45;
    pmrem.dispose();

    // Dramatic steampunk workshop lighting: warm angled key + cool cyan rim + deep shadows
    const hemi = new THREE.HemisphereLight(0xffd7a0, 0x0e181e, 0.22);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffe4b8, 2.8);
    keyLight.position.set(6.8, 7.2, 5.8);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 26;
    keyLight.shadow.camera.left = -8;
    keyLight.shadow.camera.right = 8;
    keyLight.shadow.camera.top = 5.5;
    keyLight.shadow.camera.bottom = -5.5;
    keyLight.shadow.bias = -0.0006;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38e8d8, 1.35);
    rimLight.position.set(-7.5, 4.8, -5.5);
    this.scene.add(rimLight);

    // Dynamic cursor light & explosion/unlock flash light
    this.cursorLight = new THREE.PointLight(0xffb84d, 0, 4.2, 1.8);
    this.cursorLight.position.set(0, 0.75, 0);
    this.scene.add(this.cursorLight);

    this.burstLight = new THREE.PointLight(0x38e8d8, 0, 7.5, 1.5);
    this.burstLight.position.set(0, 1.1, 0);
    this.scene.add(this.burstLight);

    // Dirt texture bridge & PBR materials
    this.dirtBridge = new DirtTextureBridge();
    this.metalMats = createMetalMaterialSet(this.dirtBridge.texture);
    this.chassisMat = createRustCoatedMaterial(this.dirtBridge.texture, {
      color: 0x26211e,
      metalness: 0.65,
      roughness: 0.48,
      coatStrength: 0.95,
    });
    this.frameMat = new THREE.MeshStandardMaterial({
      color: 0x7c5a2c,
      metalness: 0.85,
      roughness: 0.34,
    });

    // Static workbench chassis
    this.scene.add(buildChassis3D(this.chassisMat, this.frameMat));
    this.scene.add(this.sectorGroup);
    this.scene.add(this.botGroup);
    this.scene.add(this.ringGroup);

    // Instanced VFX meshes
    const sparkGeo = new THREE.BoxGeometry(0.025, 0.025, 0.22);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    this.sparkInst = new THREE.InstancedMesh(sparkGeo, sparkMat, MAX_SPARKS);
    this.sparkInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.sparkInst);

    const chunkGeo = new THREE.DodecahedronGeometry(0.05, 0);
    const chunkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.9,
      metalness: 0.15,
    });
    this.chunkInst = new THREE.InstancedMesh(chunkGeo, chunkMat, MAX_CHUNKS);
    this.chunkInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.chunkInst);

    const steamGeo = new THREE.SphereGeometry(0.11, 8, 6);
    const steamMat = new THREE.MeshBasicMaterial({
      color: 0xe2f7f5,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.steamInst = new THREE.InstancedMesh(steamGeo, steamMat, MAX_STEAM);
    this.steamInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.steamInst);

    const shavingGeo = new THREE.OctahedronGeometry(0.075, 0);
    const shavingMat = new THREE.MeshStandardMaterial({
      color: 0xffe48c,
      emissive: 0xd99b26,
      emissiveIntensity: 0.65,
      metalness: 0.95,
      roughness: 0.15,
    });
    this.shavingInst = new THREE.InstancedMesh(shavingGeo, shavingMat, MAX_SHAVINGS);
    this.shavingInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.shavingInst);

    // Expanding 3D shockwave ring pool
    const ringGeo = new THREE.TorusGeometry(1, 0.032, 8, 40);
    ringGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({
          color: 0x38e8d8,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      m.visible = false;
      this.ringGroup.add(m);
      this.ringPool.push(m);
    }

    this.resize(window.innerWidth, window.innerHeight);
  }

  resize(width: number, height: number): void {
    this.viewW = Math.max(1, width);
    this.viewH = Math.max(1, height);
    this.renderer.setSize(this.viewW, this.viewH, false);
    this.camera.aspect = this.viewW / this.viewH;

    // Fit full 12.8 x 7.6 workbench cleanly on both 16:9 desktop and portrait mobile!
    const aspect = this.camera.aspect;
    const distScale = aspect < 1.35 ? 1.35 / Math.max(0.55, aspect) : 1.0;
    this.baseCamPos.set(0, 12.5 * distScale, 5.2 * distScale);
    this.baseLookAt.set(0, 0, aspect < 1.0 ? -0.35 : 0.18);
    this.camera.updateProjectionMatrix();
  }

  rebuildSector(mech: MechanismSim): void {
    // Clear previous sector meshes
    while (this.sectorGroup.children.length > 0) {
      this.sectorGroup.remove(this.sectorGroup.children[0]);
    }
    this.gearVisuals.clear();
    this.boltVisuals.clear();
    this.conduitVisuals = [];
    this.pistonVisuals = [];
    this.gaugeVisuals = [];

    // 1. 3D Energy Conduits (copper pipes + glowing turquoise glass core)
    for (const c of mech.sector.conduits) {
      if (c.points.length < 2) continue;
      const pts3d = c.points.map(([px, py]) => worldTo3D(px, py, 0.08));
      const curve = new THREE.CatmullRomCurve3(pts3d);
      const outerGeo = new THREE.TubeGeometry(curve, 18, 0.085, 8, false);
      const outerMesh = new THREE.Mesh(outerGeo, this.metalMats.copper);
      outerMesh.receiveShadow = true;
      this.sectorGroup.add(outerMesh);

      const coreGeo = new THREE.TubeGeometry(curve, 18, 0.048, 8, false);
      const coreMat = new THREE.MeshStandardMaterial({
        color: 0x163838,
        emissive: 0x38e8d8,
        emissiveIntensity: 0,
        roughness: 0.2,
      });
      const coreMesh = new THREE.Mesh(coreGeo, coreMat);
      coreMesh.position.y = 0.055;
      this.sectorGroup.add(coreMesh);
      this.conduitVisuals.push({ coreMat });
    }

    // 2. 3D Pistons
    for (const p of mech.sector.pistons) {
      const pGroup = new THREE.Group();
      const pos = worldTo3D(p.x, p.y, 0.16);
      pGroup.position.copy(pos);
      pGroup.rotation.y = -p.angle;

      const len = p.length * WORLD_TO_3D;
      const rad = p.width * WORLD_TO_3D * 0.55;

      const cylGeo = new THREE.CylinderGeometry(rad, rad, len * 0.62, 14);
      cylGeo.rotateZ(Math.PI / 2);
      const cyl = new THREE.Mesh(cylGeo, this.metalMats.brass);
      cyl.position.x = len * 0.25;
      cyl.castShadow = true;
      cyl.receiveShadow = true;
      pGroup.add(cyl);

      const rodGeo = new THREE.CylinderGeometry(rad * 0.45, rad * 0.45, len * 0.6, 12);
      rodGeo.rotateZ(Math.PI / 2);
      const rod = new THREE.Mesh(rodGeo, this.metalMats.steel);
      rod.position.x = len * 0.65;
      rod.castShadow = true;
      pGroup.add(rod);

      const slitMat = new THREE.MeshStandardMaterial({
        color: 0x1a2828,
        emissive: 0x38e8d8,
        emissiveIntensity: 0,
      });
      const slit = new THREE.Mesh(new THREE.BoxGeometry(len * 0.35, 0.04, 0.05), slitMat);
      slit.position.set(len * 0.25, rad + 0.01, 0);
      pGroup.add(slit);

      this.sectorGroup.add(pGroup);
      this.pistonVisuals.push({
        rod,
        slitMat,
        baseX: len * 0.65,
        stroke: p.stroke * WORLD_TO_3D,
        linkedGear: p.linkedGear,
      });
    }

    // 3. 3D Pressure Gauges
    for (const g of mech.sector.gauges) {
      const gGroup = new THREE.Group();
      gGroup.position.copy(worldTo3D(g.x, g.y, 0.12));
      const r = g.radius * WORLD_TO_3D;

      const bezel = new THREE.Mesh(
        new THREE.CylinderGeometry(r, r * 1.06, 0.22, 24),
        this.metalMats.brass,
      );
      bezel.castShadow = true;
      bezel.receiveShadow = true;
      gGroup.add(bezel);

      const dial = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 0.85, r * 0.85, 0.24, 24),
        new THREE.MeshStandardMaterial({ color: 0x171b1c, roughness: 0.4, metalness: 0.2 }),
      );
      gGroup.add(dial);

      const needlePivot = new THREE.Group();
      needlePivot.position.y = 0.14;
      const needleBar = new THREE.Mesh(
        new THREE.BoxGeometry(r * 0.68, 0.025, 0.032),
        new THREE.MeshStandardMaterial({
          color: 0xff5a38,
          emissive: 0xff4520,
          emissiveIntensity: 0.8,
        }),
      );
      needleBar.position.x = r * 0.28;
      needlePivot.add(needleBar);
      gGroup.add(needlePivot);

      this.sectorGroup.add(gGroup);
      this.gaugeVisuals.push({ needle: needlePivot, linkedGear: g.linkedGear, baseX: g.x });
    }

    // 4. 3D Extruded Gears
    for (const g of mech.gears) {
      const vis = buildGearMesh3D(g, this.metalMats[g.tone], this.metalMats.gold);
      vis.group.position.copy(worldTo3D(g.x, g.y, 0.03));
      this.sectorGroup.add(vis.group);
      this.gearVisuals.set(g.id, vis);
    }

    // 5. 3D Seized Valve Bolts
    for (const b of mech.bolts) {
      const vis = buildBolt3D(b.radius);
      vis.group.position.copy(worldTo3D(b.x, b.y, 0.06));
      this.sectorGroup.add(vis.group);
      this.boltVisuals.set(b.id, vis);
    }
  }

  triggerBurstLight(wx: number, wy: number, colorHex: number, intensity = 5.5): void {
    const pt = worldTo3D(wx, wy, 1.1);
    this.burstLight.position.copy(pt);
    this.burstLight.color.setHex(colorHex);
    this.burstLight.intensity = intensity;
    this.burstLightDecay = intensity;
  }

  syncDirt(dirt: DirtGrid): void {
    this.dirtBridge.sync(dirt);
  }

  /**
   * Raycasts screen pointer coordinates directly onto the 3D workbench gear plane!
   */
  screenToWorld(clientX: number, clientY: number): { x: number; y: number } {
    this.ndc.x = (clientX / this.viewW) * 2 - 1;
    this.ndc.y = -(clientY / this.viewH) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.workPlane, this.rayHit);
    if (!hit) {
      return { x: WORLD_WIDTH * 0.5, y: WORLD_HEIGHT * 0.5 };
    }
    const w = point3DToWorld(this.rayHit);
    return {
      x: Math.max(0, Math.min(WORLD_WIDTH, w.x)),
      y: Math.max(0, Math.min(WORLD_HEIGHT, w.y)),
    };
  }

  /**
   * Projects a simulation (wx, wy, y3d) point into 2D screen pixel coordinates for the HUD overlay.
   */
  worldToScreen(wx: number, wy: number, y3d = 0.32): { x: number; y: number } {
    const v = worldTo3D(wx, wy, y3d);
    v.project(this.camera);
    return {
      x: (v.x * 0.5 + 0.5) * this.viewW,
      y: (-v.y * 0.5 + 0.5) * this.viewH,
    };
  }

  render(
    dt: number,
    time: number,
    mech: MechanismSim,
    bots: PolishBot[],
    particles: Particle[],
    shavings: ShavingPickup[],
    cursor: {
      x: number;
      y: number;
      active: boolean;
      isTurbo: boolean;
      isOverdrive: boolean;
      overheated: boolean;
    },
    cameraFx: {
      shakeX: number;
      shakeY: number;
      zoomPunch: number;
    },
  ): void {
    // 1. Subtle 3D workbench parallax + zoom punch + camera shake
    const px = ((cursor.x / WORLD_WIDTH) - 0.5) * 0.45;
    const pz = ((cursor.y / WORLD_HEIGHT) - 0.5) * 0.35;
    const punchScale = 1 - cameraFx.zoomPunch * 1.4;

    this.camera.position.set(
      this.baseCamPos.x * punchScale + px + cameraFx.shakeX * 0.018,
      this.baseCamPos.y * punchScale,
      this.baseCamPos.z * punchScale + pz + cameraFx.shakeY * 0.018,
    );
    this.camera.lookAt(
      this.baseLookAt.x + px * 0.35,
      this.baseLookAt.y,
      this.baseLookAt.z + pz * 0.35,
    );

    // 2. Dynamic cursor grinder light
    if (cursor.active && !cursor.overheated) {
      const cPos = worldTo3D(cursor.x, cursor.y, 0.72);
      this.cursorLight.position.copy(cPos);
      this.cursorLight.color.setHex(cursor.isOverdrive ? 0x38e8d8 : 0xffbe55);
      this.cursorLight.intensity = cursor.isOverdrive ? 4.2 : cursor.isTurbo ? 2.6 : 1.1;
    } else {
      this.cursorLight.intensity *= 0.85;
    }

    if (this.burstLightDecay > 0) {
      this.burstLightDecay = Math.max(0, this.burstLightDecay - dt * 12);
      this.burstLight.intensity = this.burstLightDecay;
    }

    // 3. Sync 3D Gears
    for (const g of mech.gears) {
      const vis = this.gearVisuals.get(g.id);
      if (!vis) continue;
      vis.group.rotation.y = -g.angle;

      if (g.unlocked) {
        const pulse = 1.4 + Math.sin(time * 5 + g.x * 0.02) * 0.4;
        vis.coreMat.color.setHex(g.powered ? 0x38e8d8 : 0xffd876);
        vis.coreMat.emissive.setHex(g.powered ? 0x38e8d8 : 0xffb84d);
        vis.coreMat.emissiveIntensity = g.powered ? pulse : 0.75;
      } else {
        vis.coreMat.emissiveIntensity = 0;
      }

      const ringMat = vis.ringMesh.material as THREE.MeshBasicMaterial;
      if (g.unlockFlash > 0) {
        ringMat.opacity = g.unlockFlash * 0.9;
        const s = 1 + (1 - g.unlockFlash) * 0.4;
        vis.ringMesh.scale.set(s, s, 1);
      } else {
        ringMat.opacity = 0;
      }
    }

    // 4. Sync 3D Conduits
    for (let i = 0; i < this.conduitVisuals.length; i++) {
      const energy = mech.conduitEnergy[i] ?? 0;
      const pulse = 0.85 + Math.sin(time * 7 + i) * 0.25;
      this.conduitVisuals[i].coreMat.emissiveIntensity = energy * 2.2 * pulse;
    }

    // 5. Sync 3D Pistons
    for (const pv of this.pistonVisuals) {
      const gear = mech.gearMap.get(pv.linkedGear);
      const phase = gear?.unlocked ? Math.sin(gear.angle * 2) : 0;
      pv.rod.position.x = pv.baseX + pv.stroke * (0.5 + 0.5 * phase);
      pv.slitMat.emissiveIntensity = gear?.unlocked ? 1.8 : 0;
    }

    // 6. Sync 3D Pressure Gauges
    for (const gv of this.gaugeVisuals) {
      const gear = mech.gearMap.get(gv.linkedGear);
      const pressure = gear?.unlocked
        ? 0.78 + Math.sin(time * 9 + gv.baseX) * 0.08
        : 0.1 + (gear?.cleanRatio ?? 0) * 0.45;
      gv.needle.rotation.y = -(Math.PI * 0.75 + pressure * Math.PI * 1.5);
    }

    // 7. Sync 3D Seized Bolts
    for (const b of mech.bolts) {
      const vis = this.boltVisuals.get(b.id);
      if (!vis) continue;
      vis.group.visible = !b.exploded;
      if (b.exploded) continue;

      const heatRatio = Math.min(1, b.heat / b.maxHeat);
      const basePos = worldTo3D(b.x, b.y, 0.06);
      const j = b.shake * 0.04;
      vis.group.position.set(
        basePos.x + (Math.random() - 0.5) * j,
        basePos.y,
        basePos.z + (Math.random() - 0.5) * j,
      );

      vis.bodyMat.emissive.setRGB(
        0.5 + heatRatio * 0.5,
        0.08 + heatRatio * 0.45 + (b.criticalTimer > 0 ? 0.25 : 0),
        0.02 + heatRatio * 0.1,
      );
      vis.bodyMat.emissiveIntensity = 0.7 + heatRatio * 2.8 + (b.criticalTimer > 0 ? 1.1 : 0);

      const auraMat = vis.auraMesh.material as THREE.MeshBasicMaterial;
      const pulse = 1 + Math.sin(time * (b.criticalTimer > 0 ? 15 : 5)) * 0.18;
      vis.auraMesh.scale.set(pulse, pulse, 1);
      auraMat.color.setHex(b.criticalTimer > 0 ? 0xffe066 : 0xff5a30);
      auraMat.opacity = 0.35 + heatRatio * 0.5 + (b.criticalTimer > 0 ? 0.35 : 0);
    }

    // 8. Sync 3D Polish Bots
    while (this.botVisuals.length < bots.length) {
      const bv = buildBot3D();
      this.botGroup.add(bv.group);
      this.botVisuals.push(bv);
    }
    for (let i = 0; i < this.botVisuals.length; i++) {
      const bv = this.botVisuals[i];
      if (i < bots.length) {
        const bot = bots[i];
        bv.group.visible = true;
        bv.group.position.copy(worldTo3D(bot.x, bot.y, 0.26));
        bv.group.rotation.y = -bot.angle;
        bv.brushRing.rotation.z = bot.spinAngle;
      } else {
        bv.group.visible = false;
      }
    }

    // 9. Sync 3D Instanced Particles (Sparks, Flakes, Steam, Rings)
    let sparkCount = 0;
    let chunkCount = 0;
    let steamCount = 0;
    let ringIdx = 0;

    for (const p of particles) {
      const t = Math.max(0, p.life / p.maxLife);
      if (p.kind === 'ring') {
        if (ringIdx < this.ringPool.length) {
          const rm = this.ringPool[ringIdx++];
          rm.visible = true;
          rm.position.copy(worldTo3D(p.x, p.y, 0.38));
          const rad = Math.max(0.05, p.size * WORLD_TO_3D * (1 - t * 0.82));
          rm.scale.set(rad, 1, rad);
          const mat = rm.material as THREE.MeshBasicMaterial;
          mat.color.set(p.color);
          mat.opacity = t * 0.9;
        }
      } else if (p.kind === 'spark' && sparkCount < MAX_SPARKS) {
        const pos = worldTo3D(p.x, p.y, 0.32 + Math.sin(t * Math.PI) * 0.45);
        this.dummy.position.copy(pos);
        this.dummy.rotation.set(0, -Math.atan2(p.vy, p.vx) + Math.PI / 2, 0);
        const s = 0.6 + t * 0.9;
        this.dummy.scale.set(s, s, s * 1.4);
        this.dummy.updateMatrix();
        this.sparkInst.setMatrixAt(sparkCount, this.dummy.matrix);
        this.tmpColor.set(p.color);
        this.sparkInst.setColorAt(sparkCount, this.tmpColor);
        sparkCount++;
      } else if (p.kind === 'steam' && steamCount < MAX_STEAM) {
        const pos = worldTo3D(p.x, p.y, 0.35 + (1 - t) * 1.15);
        this.dummy.position.copy(pos);
        const s = (p.size * 0.08) * (1.5 - t * 0.5);
        this.dummy.scale.set(s, s, s);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.steamInst.setMatrixAt(steamCount, this.dummy.matrix);
        steamCount++;
      } else if ((p.kind === 'flake' || p.kind === 'tar' || p.kind === 'dust') && chunkCount < MAX_CHUNKS) {
        const pos = worldTo3D(p.x, p.y, 0.28 + Math.sin(t * Math.PI) * 0.55);
        this.dummy.position.copy(pos);
        this.dummy.rotation.set(time * 8 + chunkCount, time * 6, 0);
        const s = Math.max(0.3, p.size * 0.22 * t);
        this.dummy.scale.set(s, s, s);
        this.dummy.updateMatrix();
        this.chunkInst.setMatrixAt(chunkCount, this.dummy.matrix);
        this.tmpColor.set(p.kind === 'tar' ? '#191b24' : p.kind === 'dust' ? '#8c7e6c' : '#6e2e16');
        this.chunkInst.setColorAt(chunkCount, this.tmpColor);
        chunkCount++;
      }
    }

    for (let i = ringIdx; i < this.ringPool.length; i++) {
      this.ringPool[i].visible = false;
    }

    this.sparkInst.count = sparkCount;
    this.sparkInst.instanceMatrix.needsUpdate = true;
    if (this.sparkInst.instanceColor) this.sparkInst.instanceColor.needsUpdate = true;

    this.chunkInst.count = chunkCount;
    this.chunkInst.instanceMatrix.needsUpdate = true;
    if (this.chunkInst.instanceColor) this.chunkInst.instanceColor.needsUpdate = true;

    this.steamInst.count = steamCount;
    this.steamInst.instanceMatrix.needsUpdate = true;

    // 10. Sync 3D Brass Shaving Pickups
    let shCount = 0;
    for (const s of shavings) {
      if (shCount >= MAX_SHAVINGS) break;
      const pos = worldTo3D(s.x, s.y, 0.42 + (s.magnetized ? 0.45 : Math.sin(s.life * 6) * 0.12));
      this.dummy.position.copy(pos);
      this.dummy.rotation.set(s.life * 5, s.life * 7, 0);
      const sc = s.size >= 6 ? 1.35 : 0.95;
      this.dummy.scale.set(sc, sc, sc);
      this.dummy.updateMatrix();
      this.shavingInst.setMatrixAt(shCount, this.dummy.matrix);
      shCount++;
    }
    this.shavingInst.count = shCount;
    this.shavingInst.instanceMatrix.needsUpdate = true;

    // Render 3D scene!
    this.renderer.render(this.scene, this.camera);
  }
}
