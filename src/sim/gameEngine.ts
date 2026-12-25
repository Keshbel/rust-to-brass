import { SoundEngine } from '../audio/soundEngine';
import { getSectorById } from '../data/sectors';
import { computeStats } from '../data/tree';
import {
  DirtType,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  type ComputedStats,
  type FloatingText,
  type GamePhase,
  type Particle,
  type RunSummary,
  type SaveData,
  type ShavingPickup,
} from '../data/types';
import { Scene3DRenderer } from '../render/scene3d';
import { VfxRenderer } from '../render/vfxRenderer';
import { BotSwarmSim } from './bots';
import { DirtGrid } from './dirtGrid';
import { MechanismSim } from './mechanism';

export interface HudSnapshot {
  phase: GamePhase;
  brass: number;
  runBrass: number;
  timeLeft: number;
  maxTime: number;
  gearsUnlocked: number;
  totalGears: number;
  cleanPercent: number;
  combo: number;
  sectorLabel: string;
}

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private overlayCanvas: HTMLCanvasElement;
  private overlayCtx: CanvasRenderingContext2D;
  private sound: SoundEngine;

  private dirt = new DirtGrid();
  private mech: MechanismSim;
  private bots = new BotSwarmSim();
  private scene3d: Scene3DRenderer;
  private vfxRenderer = new VfxRenderer();

  private particles: Particle[] = [];
  private shavings: ShavingPickup[] = [];
  private texts: FloatingText[] = [];

  private dpr = 1;
  private viewW = 1;
  private viewH = 1;
  private screenCursorX = 0;
  private screenCursorY = 0;

  // Pointer state in world coords
  private pointerX = WORLD_WIDTH * 0.5;
  private pointerY = WORLD_HEIGHT * 0.5;
  private prevPointerX = WORLD_WIDTH * 0.5;
  private prevPointerY = WORLD_HEIGHT * 0.5;
  private pointerActive = false;
  private pointerDown = false;
  private spaceDown = false;
  private hasPointerMoved = false;

  // Active Heat / Overdrive / Vent Shockwave state
  private toolHeat = 0;
  private overheatedTimer = 0;
  private hitStopTimer = 0;
  private zoomPunch = 0;

  // Run state
  phase: GamePhase = 'intro';
  save: SaveData;
  stats: ComputedStats;
  timeLeft = 38;
  maxTime = 38;
  runBrassEarned = 0;
  combo = 1.0;
  maxCombo = 1.0;
  private comboDecayTimer = 0;
  private laserTimer = 0;
  private shakeTime = 0;
  private shakeMag = 0;
  private introCleanCells = 0;
  private sectorClearTriggered = false;
  private hudThrottle = 0;
  private elapsed = 0;
  private runSummary: RunSummary | null = null;

  private onHudUpdate: (snap: HudSnapshot) => void;
  private onRunEnd: (summary: RunSummary) => void;
  private onSaveNeeded: () => void;
  private onIntroAutoStart: () => void;

  constructor(
    canvas: HTMLCanvasElement,
    overlayCanvas: HTMLCanvasElement,
    sound: SoundEngine,
    save: SaveData,
    callbacks: {
      onHudUpdate: (snap: HudSnapshot) => void;
      onRunEnd: (summary: RunSummary) => void;
      onSaveNeeded: () => void;
      onIntroAutoStart: () => void;
    },
  ) {
    this.canvas = canvas;
    this.overlayCanvas = overlayCanvas;
    this.overlayCtx = overlayCanvas.getContext('2d')!;
    this.sound = sound;
    this.save = save;
    this.stats = computeStats(save.upgrades);
    this.onHudUpdate = callbacks.onHudUpdate;
    this.onRunEnd = callbacks.onRunEnd;
    this.onSaveNeeded = callbacks.onSaveNeeded;
    this.onIntroAutoStart = callbacks.onIntroAutoStart;

    this.scene3d = new Scene3DRenderer(canvas);
    const sector = getSectorById(save.selectedSector);
    this.mech = new MechanismSim(sector);
    this.prepareSector(sector.id);
    this.bindInput();
    this.resize();
  }

  resize(): void {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.viewW = window.innerWidth;
    this.viewH = window.innerHeight;
    this.overlayCanvas.width = Math.floor(this.viewW * this.dpr);
    this.overlayCanvas.height = Math.floor(this.viewH * this.dpr);
    this.scene3d.resize(this.viewW, this.viewH);
  }

  refreshStats(): void {
    this.stats = computeStats(this.save.upgrades);
  }

  prepareSector(sectorId: number): void {
    this.refreshStats();
    const sector = getSectorById(sectorId);
    this.save.selectedSector = sector.id;
    this.mech.reset(sector);
    this.dirt.generateForSector(sector);
    this.scene3d.rebuildSector(this.mech);
    this.scene3d.syncDirt(this.dirt);

    const drive = sector.gears[0];
    this.bots.reset(this.stats.botCount, drive.x, drive.y);

    this.particles = [];
    this.shavings = [];
    this.texts = [];
    this.maxTime = this.stats.runDuration;
    this.timeLeft = this.maxTime;
    this.runBrassEarned = 0;
    this.combo = 1.0;
    this.maxCombo = 1.0;
    this.comboDecayTimer = 0;
    this.laserTimer = 0;
    this.toolHeat = 0;
    this.overheatedTimer = 0;
    this.hitStopTimer = 0;
    this.zoomPunch = 0;
    this.introCleanCells = 0;
    this.sectorClearTriggered = false;
    this.runSummary = null;
    this.emitHud();
  }

  startRun(preserveCurrentBoard = false): void {
    this.sound.unlock();
    this.refreshStats();
    if (!preserveCurrentBoard) {
      this.prepareSector(this.save.selectedSector);
    } else {
      const drive = this.mech.sector.gears[0];
      this.bots.syncCount(this.stats.botCount, drive.x, drive.y);
      this.maxTime = this.stats.runDuration;
      this.timeLeft = this.maxTime;
    }
    this.phase = 'playing';
    this.emitHud();
  }

  grantExtraSteam(seconds: number): void {
    if (this.runSummary) {
      this.runSummary.extraSteamClaimed = true;
    }
    this.timeLeft = Math.min(this.maxTime, seconds);
    this.phase = 'playing';
    this.spawnText(WORLD_WIDTH * 0.5, WORLD_HEIGHT * 0.45, `+${seconds} СЕК ПАРА!`, '#38e8d8', 1.4);
    this.sound.playBoltExplode(false);
    this.emitHud();
  }

  claimDoubleRunBrass(): number {
    if (!this.runSummary || this.runSummary.doubleClaimed) return 0;
    this.runSummary.doubleClaimed = true;
    const bonus = this.runSummary.brassEarned;
    this.save.brass += bonus;
    this.save.totalBrassEarned += bonus;
    this.runSummary.brassEarned *= 2;
    this.onSaveNeeded();
    this.emitHud();
    return bonus;
  }

  finishRunEarly(): void {
    if (this.phase !== 'playing') return;
    this.endRun(false);
  }

  setPhase(next: GamePhase): void {
    this.phase = next;
    if (next !== 'playing' && next !== 'intro') {
      this.sound.updateGrind(false, DirtType.Clean, false);
    }
    this.emitHud();
  }

  private screenToWorld(clientX: number, clientY: number): { x: number; y: number } {
    this.screenCursorX = clientX;
    this.screenCursorY = clientY;
    return this.scene3d.screenToWorld(clientX, clientY);
  }

  private bindInput(): void {
    const updatePos = (clientX: number, clientY: number) => {
      const pt = this.screenToWorld(clientX, clientY);
      this.pointerX = Math.max(0, Math.min(WORLD_WIDTH, pt.x));
      this.pointerY = Math.max(0, Math.min(WORLD_HEIGHT, pt.y));
      this.hasPointerMoved = true;
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      this.sound.unlock();
      this.pointerDown = true;
      this.pointerActive = true;
      updatePos(e.clientX, e.clientY);
      this.prevPointerX = this.pointerX;
      this.prevPointerY = this.pointerY;
    });

    window.addEventListener('pointermove', (e) => {
      if (this.phase !== 'playing' && this.phase !== 'intro') return;
      if (e.pointerType === 'mouse' || this.pointerDown) {
        this.pointerActive = true;
        updatePos(e.clientX, e.clientY);
      }
    });

    window.addEventListener('pointerup', (e) => {
      if (this.pointerDown) {
        this.tryTriggerVentBurst();
      }
      this.pointerDown = false;
      if (e.pointerType !== 'mouse') {
        this.pointerActive = false;
      }
    });

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && (this.phase === 'playing' || this.phase === 'intro')) {
        e.preventDefault();
        this.sound.unlock();
        this.spaceDown = true;
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') {
        if (this.spaceDown) this.tryTriggerVentBurst();
        this.spaceDown = false;
      }
    });

    this.canvas.addEventListener('pointerleave', () => {
      if (!this.pointerDown) {
        this.pointerActive = false;
      }
    });
  }

  private tryTriggerVentBurst(): void {
    if (this.phase !== 'playing') return;
    if (this.overheatedTimer > 0) return;
    if (this.toolHeat >= 0.65 && this.toolHeat <= 0.96) {
      // PERFECT ACTIVE VENT!
      this.toolHeat = 0;
      const r = this.stats.ventBlastRadius;
      const cleared = this.dirt.blastCircle(this.pointerX, this.pointerY, r, 99);
      this.sound.playVentBurst();
      this.scene3d.triggerBurstLight(this.pointerX, this.pointerY, 0x38e8d8, 6.5);
      this.addShake(0.22, 6);
      this.hitStopTimer = 0.032;
      this.zoomPunch = 0.022;
      this.comboDecayTimer = 3.2;

      this.particles.push({
        x: this.pointerX,
        y: this.pointerY,
        vx: 0,
        vy: 0,
        size: r,
        life: 0.34,
        maxLife: 0.34,
        kind: 'ring',
        color: '#38e8d8',
        gravity: 0,
      });

      for (let i = 0; i < 16; i++) {
        this.spawnSpark(this.pointerX, this.pointerY, 260 + Math.random() * 140, i % 2 === 0 ? '#38e8d8' : '#ffe580', false);
      }

      // Vent blast also surges nearby seized bolts!
      const heatRes = this.mech.heatBolts(
        this.pointerX,
        this.pointerY,
        r * 0.72,
        0.55,
        this.stats,
        this.dirt,
        this.combo,
        1.8,
      );
      for (const exp of heatRes.explosions) {
        this.handleBoltExplosion(exp);
      }

      if (cleared > 0) {
        const val = Math.max(4, Math.round(cleared * 0.32 * this.mech.sector.rewardMult * this.stats.brassMultiplier * this.combo));
        this.spawnShaving(this.pointerX, this.pointerY, val);
      }
      this.spawnText(this.pointerX, this.pointerY - 24, 'ПАР-СБРОС!', '#38e8d8', 1.25);
    }
  }

  update(dt: number): void {
    this.elapsed += dt;
    if (this.phase !== 'playing' && this.phase !== 'intro') {
      return;
    }

    // Crisp micro hit-stop for heavy impacts
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      return;
    }
    if (this.zoomPunch > 0) {
      this.zoomPunch = Math.max(0, this.zoomPunch - dt * 0.14);
    }

    const isPlaying = this.phase === 'playing';
    let isGrindingNow = false;
    let dominantDirt = DirtType.Clean;
    let heatingAnyBolt = false;

    // Manage Overheat cooldown & Turbo heat buildup
    const wantsTurbo = (this.pointerDown || this.spaceDown) && this.pointerActive;
    if (this.overheatedTimer > 0) {
      this.overheatedTimer = Math.max(0, this.overheatedTimer - dt);
      this.toolHeat = Math.max(0, this.overheatedTimer / 1.45);
      if (Math.random() < 0.45) {
        this.particles.push({
          x: this.pointerX + (Math.random() - 0.5) * 16,
          y: this.pointerY + (Math.random() - 0.5) * 16,
          vx: (Math.random() - 0.5) * 45,
          vy: -45 - Math.random() * 45,
          size: 8 + Math.random() * 7,
          life: 0.4,
          maxLife: 0.4,
          kind: 'steam',
          color: '#ff9682',
          gravity: -25,
        });
      }
    } else if (wantsTurbo && isPlaying) {
      this.toolHeat += dt * 0.46;
      if (this.toolHeat >= 1.0) {
        this.toolHeat = 1.0;
        this.overheatedTimer = 1.45;
        this.sound.playOverheat();
        this.addShake(0.18, 4.5);
        this.spawnText(this.pointerX, this.pointerY - 22, 'ПЕРЕГРЕВ!', '#ff5640', 1.15);
      }
    } else {
      this.toolHeat = Math.max(0, this.toolHeat - dt * 0.55);
    }

    const isTurbo = wantsTurbo && this.overheatedTimer <= 0;
    const isOverdrive = isTurbo && this.toolHeat >= 0.65 && this.toolHeat <= 0.94;

    // 1. Player tool grinding (passive hover = gentle; Hold LMB/Space = Turbo + Overdrive!)
    if (this.pointerActive && this.hasPointerMoved && this.overheatedTimer <= 0) {
      const moveDist = Math.hypot(
        this.pointerX - this.prevPointerX,
        this.pointerY - this.prevPointerY,
      );
      const steps = Math.max(1, Math.min(6, Math.ceil(moveDist / 16)));
      const stepDt = dt / steps;
      const sweepBoost = moveDist > 12 ? this.stats.trailWidth : 1;
      const effRadius =
        this.stats.toolRadius *
        (isOverdrive ? 1.14 : isTurbo ? 1.04 : 0.88) *
        (0.94 + Math.min(0.28, (sweepBoost - 1) * 0.45));

      const powerMult = isOverdrive ? 3.1 : isTurbo ? 2.05 : 0.62;
      const armorPower =
        this.stats.rustPower *
        this.stats.armorPen *
        (isOverdrive ? 2.4 : isTurbo ? 1.15 : 0.18);

      let totalCleared = 0;
      let totalRustHits = 0;
      let totalArmorHits = 0;

      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const sx = this.prevPointerX + (this.pointerX - this.prevPointerX) * t;
        const sy = this.prevPointerY + (this.pointerY - this.prevPointerY) * t;

        const gRes = this.dirt.grindCircle(
          sx,
          sy,
          effRadius,
          stepDt,
          this.stats.dustPower * (isTurbo ? 1.4 : 0.9),
          this.stats.rustPower * powerMult,
          this.stats.tarPower * (isOverdrive ? 3.2 : isTurbo ? 1.9 : 0.45),
          armorPower,
          s === steps,
        );

        if (gRes.damageDealt > 0.004) {
          isGrindingNow = true;
          dominantDirt = gRes.dominantType;
        }
        totalCleared += gRes.cellsCleared;
        totalRustHits += gRes.hitRust + gRes.hitTar + gRes.hitArmored;
        totalArmorHits += gRes.hitArmored;

        if (gRes.clearedPositions.length > 0) {
          this.spawnGrindVfx(gRes.clearedPositions, sx - this.prevPointerX, sy - this.prevPointerY);
        }
      }

      // Metallic deflection dink when weak tool scrapes Armored Scale
      if (totalArmorHits > 4 && !isOverdrive && this.stats.armorPen < 0.75) {
        this.sound.playArmorDink();
        if (Math.random() < 0.75) {
          this.spawnSpark(this.pointerX, this.pointerY, 310, '#c8e4ff', false);
        }
      }

      // Heat seized bolts near cursor (much faster with Turbo / Overdrive!)
      const heatRes = this.mech.heatBolts(
        this.pointerX,
        this.pointerY,
        this.stats.toolRadius + 4,
        dt,
        this.stats,
        this.dirt,
        this.combo,
        isOverdrive ? 2.6 : isTurbo ? 1.85 : 0.55,
      );
      heatingAnyBolt = heatRes.heatingAny;
      if (heatingAnyBolt) {
        isGrindingNow = true;
        if (Math.random() < 0.65) {
          this.spawnSpark(this.pointerX, this.pointerY, 210, '#ff8e47', false);
        }
      }
      for (const exp of heatRes.explosions) {
        this.handleBoltExplosion(exp);
      }

      // Award shavings & combo from cleared cells
      if (totalCleared > 0) {
        this.comboDecayTimer = 2.4;
        if (this.phase === 'intro') {
          this.introCleanCells += totalCleared;
          if (this.introCleanCells >= 85) {
            this.onIntroAutoStart();
          }
        }
        const shavingsCount = Math.min(4, Math.ceil(totalCleared / 6));
        const valPerShaving = Math.max(
          1,
          Math.round(
            (totalCleared *
              0.22 *
              (isOverdrive ? 1.45 : 1) *
              this.mech.sector.rewardMult *
              this.stats.brassMultiplier *
              this.combo) /
              shavingsCount,
          ),
        );
        for (let k = 0; k < shavingsCount; k++) {
          this.spawnShaving(
            this.pointerX + (Math.random() - 0.5) * 32,
            this.pointerY + (Math.random() - 0.5) * 32,
            valPerShaving,
          );
        }
      }

      // Continuous grinding sparks when rubbing hard rust/tar
      if (totalRustHits > 0 && Math.random() < (isTurbo ? 0.96 : 0.65)) {
        const sparkCount = Math.min(isOverdrive ? 6 : 4, 1 + Math.floor(totalRustHits / 8));
        for (let i = 0; i < sparkCount; i++) {
          const canRicochet =
            this.stats.ricochetCount > 0 && Math.random() < 0.16 * this.stats.ricochetCount;
          this.spawnSpark(
            this.pointerX + (Math.random() - 0.5) * this.stats.toolRadius * 0.7,
            this.pointerY + (Math.random() - 0.5) * this.stats.toolRadius * 0.7,
            (isTurbo ? 300 : 210) + Math.random() * 170,
            canRicochet ? '#38e8d8' : isOverdrive ? '#fff099' : '#ffd26a',
            canRicochet,
          );
        }
      }

      // Periodic Laser Ring synergy
      if (isPlaying && this.stats.laserRingInterval > 0) {
        this.laserTimer += dt;
        if (this.laserTimer >= this.stats.laserRingInterval) {
          this.laserTimer = 0;
          this.triggerLaserRing(this.pointerX, this.pointerY);
        }
      }
    }

    this.prevPointerX = this.pointerX;
    this.prevPointerY = this.pointerY;

    this.sound.updateGrind(isGrindingNow, dominantDirt, heatingAnyBolt, isTurbo, isOverdrive);

    // 2. Polish bots simulation
    if (isPlaying && this.bots.bots.length > 0) {
      const botRes = this.bots.update(dt, this.dirt, this.mech, this.stats, this.combo);
      for (const ping of botRes.pings) {
        if (ping.hitRust && Math.random() < 0.45) {
          this.spawnSpark(ping.x, ping.y, 140, '#ffe285', false);
        }
        if (ping.cellsCleared > 0) {
          const amt = Math.max(
            1,
            Math.round(ping.cellsCleared * 0.4 * this.mech.sector.rewardMult * this.stats.brassMultiplier * this.combo),
          );
          this.spawnShaving(ping.x, ping.y, amt);
        }
      }
      for (const exp of botRes.boltExplosions) {
        this.handleBoltExplosion(exp);
      }
    }

    // 3. Mechanism gears & conduits update
    const mechOut = this.mech.update(dt, this.dirt, this.stats, this.combo, isPlaying);

    if (mechOut.newCriticalBolt) {
      this.sound.playCriticalAlert();
      this.spawnText(
        mechOut.newCriticalBolt.x,
        mechOut.newCriticalBolt.y - 34,
        'АВАРИЙНЫЙ КЛАПАН! +4.5с',
        '#ffe066',
        1.2,
      );
    }

    for (const bo of mechOut.blowouts) {
      this.sound.playOverheat();
      this.addShake(0.28, 7);
      for (let i = 0; i < 16; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 70 + Math.random() * 150;
        this.particles.push({
          x: bo.bolt.x,
          y: bo.bolt.y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          size: 7 + Math.random() * 6,
          life: 0.45,
          maxLife: 0.45,
          kind: 'tar',
          color: '#181a24',
          gravity: 190,
        });
      }
      this.spawnText(bo.bolt.x, bo.bolt.y - 20, 'ПРОРЫВ МАЗУТА!', '#ff5640', 1.25);
    }

    for (const ev of mechOut.unlockedGears) {
      this.sound.playGearUnlock(ev.chainCount);
      this.scene3d.triggerBurstLight(ev.gear.x, ev.gear.y, 0xffe48a, 7.5);
      this.addShake(0.26, 7.5);
      this.hitStopTimer = 0.042;
      this.zoomPunch = 0.028;
      this.comboDecayTimer = 3.8;

      // Turquoise torque lightning arcs to already-unlocked neighbors!
      for (const nId of ev.gear.neighbors) {
        const nb = this.mech.gearMap.get(nId);
        if (nb && nb.unlocked) {
          this.particles.push({
            x: ev.gear.x,
            y: ev.gear.y,
            tx: nb.x,
            ty: nb.y,
            vx: 0,
            vy: 0,
            size: 3,
            life: 0.35,
            maxLife: 0.35,
            kind: 'arc',
            color: '#38e8d8',
            gravity: 0,
          });
        }
      }

      // Steam & golden spark burst around unlocked gear
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        const px = ev.gear.x + Math.cos(a) * ev.gear.radius * 0.85;
        const py = ev.gear.y + Math.sin(a) * ev.gear.radius * 0.85;
        this.particles.push({
          x: px,
          y: py,
          vx: Math.cos(a) * (70 + Math.random() * 90),
          vy: Math.sin(a) * (70 + Math.random() * 90),
          size: 10 + Math.random() * 10,
          life: 0.55 + Math.random() * 0.25,
          maxLife: 0.8,
          kind: 'steam',
          color: '#d8f7f4',
          gravity: -18,
        });
        this.spawnSpark(px, py, 240, '#ffe48a', false);
      }

      // Spawn celebratory brass shavings
      const pieces = 6;
      const perPiece = Math.max(2, Math.round(ev.reward / pieces));
      for (let k = 0; k < pieces; k++) {
        this.spawnShaving(
          ev.gear.x + (Math.random() - 0.5) * ev.gear.radius,
          ev.gear.y + (Math.random() - 0.5) * ev.gear.radius,
          perPiece,
        );
      }

      this.spawnText(
        ev.gear.x,
        ev.gear.y - 12,
        `КЛАЦ! +${ev.reward}`,
        '#ffe48a',
        ev.gear.isTurbine ? 1.55 : 1.25,
      );
    }

    for (const tick of mechOut.passiveTicks) {
      this.spawnShaving(tick.gear.x, tick.gear.y, tick.amount);
      if (Math.random() < 0.35) {
        this.spawnText(tick.gear.x, tick.gear.y - tick.gear.radius * 0.45, `+${tick.amount}`, '#38e8d8', 0.85);
      }
    }

    // 4. Combo multiplier calculation
    const unlockedCount = this.mech.getUnlockedGearCount();
    const targetCombo = 1 + unlockedCount * this.stats.comboPerGear + (this.comboDecayTimer > 0 ? 0.25 : 0);
    if (this.comboDecayTimer > 0) this.comboDecayTimer = Math.max(0, this.comboDecayTimer - dt);
    this.combo += (targetCombo - this.combo) * Math.min(1, dt * 4.5);
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;

    // 5. Update particles (including ricochet sparks that actually chip rust!)
    this.updateParticles(dt);

    // 6. Update magnetic shavings
    this.updateShavings(dt);

    // 7. Update floating texts
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const ft = this.texts[i];
      ft.life -= dt;
      ft.y += ft.vy * dt;
      if (ft.life <= 0) this.texts.splice(i, 1);
    }

    // 8. Sync GPU Dirt DataTexture for modified cells
    this.scene3d.syncDirt(this.dirt);

    // 9. Camera shake decay
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
    }

    // 10. Steam pressure timer & sector completion check
    if (isPlaying) {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      const cleanPct = this.dirt.getCleanPercent();

      if (!this.sectorClearTriggered && unlockedCount === this.mech.gears.length && cleanPct >= 86) {
        this.sectorClearTriggered = true;
        const clearBonus = Math.round(140 * this.mech.sector.rewardMult * this.stats.brassMultiplier);
        this.addBrass(clearBonus);
        this.spawnText(WORLD_WIDTH * 0.5, WORLD_HEIGHT * 0.4, `СЕКТОР ОЖИВЛЁН! +${clearBonus}`, '#38e8d8', 1.6);
        this.sound.playGearUnlock(10);
        this.endRun(true);
        return;
      }

      if (this.timeLeft <= 0) {
        this.endRun(false);
        return;
      }
    }

    this.hudThrottle -= dt;
    if (this.hudThrottle <= 0) {
      this.hudThrottle = 0.08;
      this.emitHud();
    }
  }

  private triggerLaserRing(x: number, y: number): void {
    this.sound.playLaserRing();
    const r = this.stats.laserRingRadius;
    const cleared = this.dirt.blastCircle(x, y, r, this.stats.laserRingPower);
    this.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      size: r,
      life: 0.36,
      maxLife: 0.36,
      kind: 'ring',
      color: '#38e8d8',
      gravity: 0,
    });
    if (cleared > 0) {
      const amt = Math.max(2, Math.round(cleared * 0.35 * this.mech.sector.rewardMult * this.stats.brassMultiplier * this.combo));
      this.spawnShaving(x, y, amt);
    }
  }

  private handleBoltExplosion(exp: ReturnType<MechanismSim['heatBolts']>['explosions'][number]): void {
    this.sound.playBoltExplode(exp.isChain);
    this.scene3d.triggerBurstLight(
      exp.bolt.x,
      exp.bolt.y,
      exp.wasCritical ? 0x38e8d8 : 0xff8c38,
      8.5,
    );
    this.addShake(0.34, exp.isChain || exp.wasCritical ? 11 : 8.5);
    this.hitStopTimer = 0.045;
    this.zoomPunch = exp.wasCritical ? 0.036 : 0.026;

    if (exp.wasCritical) {
      this.timeLeft = Math.min(this.maxTime + 8, this.timeLeft + 4.5);
      this.combo += 0.6;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    }

    // Expanding steam ring
    this.particles.push({
      x: exp.bolt.x,
      y: exp.bolt.y,
      vx: 0,
      vy: 0,
      size: exp.blastRadius,
      life: 0.42,
      maxLife: 0.42,
      kind: 'ring',
      color: '#ffe08a',
      gravity: 0,
    });

    // Steam clouds & sparks
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 80 + Math.random() * 240;
      this.particles.push({
        x: exp.bolt.x,
        y: exp.bolt.y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 12 + Math.random() * 14,
        life: 0.5 + Math.random() * 0.35,
        maxLife: 0.85,
        kind: 'steam',
        color: i % 3 === 0 ? '#ffe5b8' : '#e0f7f6',
        gravity: -25,
      });
      if (i % 2 === 0) {
        this.spawnSpark(exp.bolt.x, exp.bolt.y, 320, '#ffae42', false);
      }
    }

    const totalVal = exp.reward + Math.round(exp.cellsCleared * 0.25 * this.mech.sector.rewardMult);
    for (let k = 0; k < 5; k++) {
      this.spawnShaving(
        exp.bolt.x + (Math.random() - 0.5) * 40,
        exp.bolt.y + (Math.random() - 0.5) * 40,
        Math.max(2, Math.round(totalVal / 5)),
      );
    }
    this.spawnText(
      exp.bolt.x,
      exp.bolt.y - 16,
      exp.wasCritical
        ? `СБРОС +4.5с! +${totalVal}`
        : exp.isChain
          ? `ЦЕПНОЙ ПАР! +${totalVal}`
          : `ПАРОВОЙ УДАР! +${totalVal}`,
      exp.wasCritical ? '#38e8d8' : '#ff9447',
      exp.wasCritical ? 1.45 : 1.3,
    );
  }

  private spawnGrindVfx(
    positions: Array<{ x: number; y: number; type: DirtType }>,
    dx: number,
    dy: number,
  ): void {
    const step = Math.max(1, Math.floor(positions.length / 6));
    const moveAngle = Math.atan2(dy, dx);
    for (let i = 0; i < positions.length; i += step) {
      const pos = positions[i];
      if (this.particles.length > 360) break;

      if (pos.type === DirtType.Dust) {
        this.particles.push({
          x: pos.x,
          y: pos.y,
          vx: (Math.random() - 0.5) * 90 + Math.cos(moveAngle) * 40,
          vy: (Math.random() - 0.5) * 90 - 25,
          size: 4 + Math.random() * 4,
          life: 0.32 + Math.random() * 0.2,
          maxLife: 0.52,
          kind: 'dust',
          color: 'rgba(155, 138, 118, 0.7)',
          gravity: -15,
        });
      } else if (pos.type === DirtType.Rust) {
        this.particles.push({
          x: pos.x,
          y: pos.y,
          vx: (Math.random() - 0.5) * 160,
          vy: -40 - Math.random() * 110,
          size: 3 + Math.random() * 3.5,
          life: 0.38 + Math.random() * 0.22,
          maxLife: 0.6,
          kind: 'flake',
          color: Math.random() < 0.5 ? '#5c2816' : '#853c1d',
          gravity: 340,
        });
      } else {
        this.particles.push({
          x: pos.x,
          y: pos.y,
          vx: (Math.random() - 0.5) * 110,
          vy: -30 - Math.random() * 80,
          size: 4 + Math.random() * 3,
          life: 0.4 + Math.random() * 0.2,
          maxLife: 0.6,
          kind: 'tar',
          color: '#1b1d24',
          gravity: 280,
        });
      }
    }
  }

  private spawnSpark(
    x: number,
    y: number,
    speed: number,
    color: string,
    ricochet: boolean,
  ): void {
    if (this.particles.length > 380) return;
    const a = Math.random() * Math.PI * 2;
    this.particles.push({
      x,
      y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      size: ricochet ? 2.8 : 2.1,
      life: ricochet ? 0.42 : 0.22 + Math.random() * 0.16,
      maxLife: ricochet ? 0.42 : 0.38,
      kind: 'spark',
      color,
      gravity: ricochet ? 90 : 220,
      ricochet,
      ricochetPower: ricochet ? this.stats.ricochetDamage : 0,
    });
  }

  private spawnShaving(x: number, y: number, value: number): void {
    if (this.shavings.length > 90) {
      // Auto-collect oldest to keep frame rate locked at 60 FPS
      const oldest = this.shavings.shift();
      if (oldest) this.addBrass(oldest.value);
    }
    const a = Math.random() * Math.PI * 2;
    const spd = 40 + Math.random() * 75;
    this.shavings.push({
      x,
      y,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd - 30,
      value,
      life: 0,
      magnetized: false,
      size: value >= 15 ? 6.5 : 4.8,
    });
  }

  private spawnText(x: number, y: number, text: string, color: string, scale = 1): void {
    if (this.texts.length > 24) this.texts.shift();
    this.texts.push({
      x,
      y,
      vy: -42,
      text,
      color,
      life: 0.95,
      maxLife: 0.95,
      scale,
    });
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      if (p.kind === 'ring') continue;

      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      // Ricochet spark chips rust it flies into!
      if (p.ricochet && p.ricochetPower && p.ricochetPower > 0) {
        const t = this.dirt.getTypeAtWorld(p.x, p.y);
        if (t !== DirtType.Clean) {
          this.dirt.blastCircle(p.x, p.y, 16, p.ricochetPower * 2.2);
          p.ricochet = false;
          p.vx *= -0.5;
          p.vy *= -0.5;
        }
      }
    }
  }

  private updateShavings(dt: number): void {
    const hudTargetX = 115;
    const hudTargetY = 26;

    for (let i = this.shavings.length - 1; i >= 0; i--) {
      const s = this.shavings[i];
      s.life += dt;

      // Magnetize toward cursor or auto-collect after 0.55s toward HUD counter
      if (!s.magnetized) {
        const distCursor = Math.hypot(this.pointerX - s.x, this.pointerY - s.y);
        if (distCursor < this.stats.magnetRadius || s.life > 0.55) {
          s.magnetized = true;
        } else {
          s.vx *= 0.92;
          s.vy *= 0.92;
          s.x += s.vx * dt;
          s.y += s.vy * dt;
        }
      }

      if (s.magnetized) {
        const dx = hudTargetX - s.x;
        const dy = hudTargetY - s.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 28 || s.life > 2.2) {
          this.addBrass(s.value);
          this.sound.playPickup(this.combo);
          this.shavings.splice(i, 1);
          continue;
        }
        const pull = 780 + s.life * 450;
        s.x += (dx / dist) * pull * dt;
        s.y += (dy / dist) * pull * dt;
      }
    }
  }

  private addBrass(amount: number): void {
    const val = Math.max(1, Math.round(amount));
    this.runBrassEarned += val;
    this.save.brass += val;
    this.save.totalBrassEarned += val;
  }

  private addShake(duration: number, magnitude: number): void {
    this.shakeTime = Math.max(this.shakeTime, duration);
    this.shakeMag = Math.max(this.shakeMag, magnitude);
  }

  private endRun(sectorCleared: boolean): void {
    // Collect any remaining floating shavings immediately
    for (const s of this.shavings) {
      this.addBrass(s.value);
    }
    this.shavings = [];

    this.sound.updateGrind(false, DirtType.Clean, false);
    this.phase = 'summary';

    const cleanPct = Math.round(this.dirt.getCleanPercent());
    const prevBest = this.save.bestCleanBySector[this.mech.sector.id] ?? 0;
    if (cleanPct > prevBest) {
      this.save.bestCleanBySector[this.mech.sector.id] = cleanPct;
    }
    this.save.runsCompleted++;
    this.onSaveNeeded();

    const prevExtra = this.runSummary?.extraSteamClaimed ?? false;
    this.runSummary = {
      brassEarned: this.runBrassEarned,
      gearsUnlocked: this.mech.getUnlockedGearCount(),
      totalGears: this.mech.gears.length,
      cleanPercent: cleanPct,
      maxCombo: this.maxCombo,
      sectorCleared,
      doubleClaimed: false,
      extraSteamClaimed: prevExtra,
    };

    this.emitHud();
    this.onRunEnd(this.runSummary);
  }

  private emitHud(): void {
    this.onHudUpdate({
      phase: this.phase,
      brass: this.save.brass,
      runBrass: this.runBrassEarned,
      timeLeft: this.timeLeft,
      maxTime: this.maxTime,
      gearsUnlocked: this.mech.getUnlockedGearCount(),
      totalGears: this.mech.gears.length,
      cleanPercent: Math.round(this.dirt.getCleanPercent()),
      combo: this.combo,
      sectorLabel: `${this.mech.sector.code} · ${this.mech.sector.name}`,
    });
  }

  render(): void {
    // Micro screen shake
    let sx = 0;
    let sy = 0;
    if (this.shakeTime > 0) {
      const m = this.shakeMag * (this.shakeTime / 0.32);
      sx = (Math.random() - 0.5) * m * 2;
      sy = (Math.random() - 0.5) * m * 2;
    }

    const isTurbo = (this.pointerDown || this.spaceDown) && this.overheatedTimer <= 0;
    const isOverdrive = isTurbo && this.toolHeat >= 0.65 && this.toolHeat <= 0.94;

    // 1. Render 3D WebGL PBR workbench scene
    this.scene3d.render(
      0.016,
      this.elapsed,
      this.mech,
      this.bots.bots,
      this.particles,
      this.shavings,
      {
        x: this.pointerX,
        y: this.pointerY,
        active: this.pointerActive && (this.phase === 'playing' || this.phase === 'intro'),
        isTurbo,
        isOverdrive,
        overheated: this.overheatedTimer > 0,
      },
      {
        shakeX: sx,
        shakeY: sy,
        zoomPunch: this.zoomPunch,
      },
    );

    // 2. Render crisp 2D projected HUD overlay (gear progress, lock tethers, critical timers, floating texts, cursor reticle)
    const ctx = this.overlayCtx;
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.viewW, this.viewH);

    // Gear progress & lock tether overlays projected from 3D
    for (const g of this.mech.gears) {
      if (g.unlocked) continue;
      const gp = this.scene3d.worldToScreen(g.x, g.y, 0.32);

      if (g.jammedByBolt && g.lockedByBolt) {
        const bolt = this.mech.bolts.find((b) => b.id === g.lockedByBolt);
        if (bolt && !bolt.exploded) {
          const bp = this.scene3d.worldToScreen(bolt.x, bolt.y, 0.48);
          ctx.save();
          ctx.setLineDash([6, 6]);
          ctx.strokeStyle = 'rgba(255, 86, 54, 0.8)';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(gp.x, gp.y);
          ctx.lineTo(bp.x, bp.y);
          ctx.stroke();
          ctx.restore();
        }
      }

      if (g.cleanRatio >= 0.14) {
        const edgePt = this.scene3d.worldToScreen(g.x + g.radius, g.y, 0.32);
        const screenR = Math.max(18, Math.hypot(edgePt.x - gp.x, edgePt.y - gp.y));
        const pct = Math.min(1, g.cleanRatio / this.stats.gearUnlockThreshold);
        ctx.save();
        ctx.beginPath();
        ctx.arc(gp.x, gp.y, screenR + 4, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
        ctx.strokeStyle = g.jammedByBolt
          ? 'rgba(255, 93, 59, 0.92)'
          : pct > 0.78
            ? 'rgba(56, 232, 216, 0.95)'
            : 'rgba(255, 224, 138, 0.72)';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.stroke();

        if (g.jammedByBolt && pct >= 0.92) {
          ctx.font = '800 11px "Segoe UI", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#ff6d4d';
          ctx.strokeStyle = 'rgba(0,0,0,0.85)';
          ctx.lineWidth = 3;
          ctx.strokeText('ЗАЖАТА БОЛТОМ!', gp.x, gp.y - screenR - 8);
          ctx.fillText('ЗАЖАТА БОЛТОМ!', gp.x, gp.y - screenR - 8);
        }
        ctx.restore();
      }
    }

    // Seized Bolt heat rings & Critical Valve countdowns
    for (const b of this.mech.bolts) {
      if (b.exploded) continue;
      const bp = this.scene3d.worldToScreen(b.x, b.y, 0.52);
      const heatRatio = Math.min(1, b.heat / b.maxHeat);

      if (b.criticalTimer > 0) {
        const critRatio = b.criticalTimer / Math.max(0.1, b.criticalMax);
        const beaconR = 26 + Math.sin(this.elapsed * 16) * 3;
        ctx.save();
        ctx.beginPath();
        ctx.arc(bp.x, bp.y, beaconR, -Math.PI / 2, -Math.PI / 2 + critRatio * Math.PI * 2);
        ctx.strokeStyle = critRatio < 0.35 ? '#ff3b2f' : '#ffe066';
        ctx.lineWidth = 4;
        ctx.stroke();

        ctx.font = '900 11px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = 'rgba(0,0,0,0.9)';
        ctx.lineWidth = 3.5;
        const lbl = `СБРОС ${b.criticalTimer.toFixed(1)}с (+4.5с)`;
        ctx.strokeText(lbl, bp.x, bp.y - beaconR - 7);
        ctx.fillStyle = '#ffe066';
        ctx.fillText(lbl, bp.x, bp.y - beaconR - 7);
        ctx.restore();
      }

      if (heatRatio > 0.03) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(bp.x, bp.y, 19, -Math.PI / 2, -Math.PI / 2 + heatRatio * Math.PI * 2);
        ctx.strokeStyle = heatRatio > 0.72 ? '#fff4b8' : '#ff6b35';
        ctx.lineWidth = 3.2;
        ctx.stroke();
        ctx.restore();
      }
    }

    // Torque lightning arcs projected from 3D
    for (const p of this.particles) {
      if (p.kind !== 'arc' || p.tx === undefined || p.ty === undefined) continue;
      const p1 = this.scene3d.worldToScreen(p.x, p.y, 0.36);
      const p2 = this.scene3d.worldToScreen(p.tx, p.ty, 0.36);
      const t = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.strokeStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 12;
      ctx.globalAlpha = t;
      ctx.lineWidth = 2.8 * t + 0.8;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo((p1.x + p2.x) * 0.5 + (Math.random() - 0.5) * 24, (p1.y + p2.y) * 0.5 + (Math.random() - 0.5) * 24);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.restore();
    }

    // Floating score / status texts projected from 3D
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const ft of this.texts) {
      const sp = this.scene3d.worldToScreen(ft.x, ft.y, 0.58);
      const t = Math.max(0, ft.life / ft.maxLife);
      ctx.globalAlpha = Math.min(1, t * 1.6);
      ctx.font = `900 ${Math.round(16 * ft.scale)}px "Segoe UI", system-ui, sans-serif`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(10, 6, 4, 0.9)';
      ctx.strokeText(ft.text, sp.x, sp.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, sp.x, sp.y);
    }
    ctx.restore();

    // Fever high-combo screen vignette glow
    if (this.phase === 'playing' && this.combo >= 2.2) {
      const feverAlpha = Math.min(0.42, (this.combo - 2.0) * 0.16);
      ctx.save();
      ctx.strokeStyle = `rgba(56, 232, 216, ${feverAlpha})`;
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, this.viewW - 8, this.viewH - 8);
      ctx.restore();
    }

    // Crisp Heat / Overdrive cursor reticle at exact screen cursor position
    if ((this.phase === 'playing' || this.phase === 'intro') && this.pointerActive) {
      const laserProg =
        this.stats.laserRingInterval > 0 ? this.laserTimer / this.stats.laserRingInterval : 0;
      const edge = this.scene3d.worldToScreen(
        this.pointerX + this.stats.toolRadius,
        this.pointerY,
        0.28,
      );
      const center = this.scene3d.worldToScreen(this.pointerX, this.pointerY, 0.28);
      const screenRadius = Math.max(18, Math.hypot(edge.x - center.x, edge.y - center.y));

      this.vfxRenderer.renderCursorTool(
        ctx,
        this.screenCursorX || center.x,
        this.screenCursorY || center.y,
        screenRadius,
        this.pointerActive,
        this.dirt.getTypeAtWorld(this.pointerX, this.pointerY) !== DirtType.Clean,
        this.elapsed,
        laserProg,
        this.toolHeat,
        isTurbo,
        this.overheatedTimer > 0,
      );
    }

    ctx.restore();
  }
}
