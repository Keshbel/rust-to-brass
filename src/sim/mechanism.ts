import type {
  BoltState,
  ComputedStats,
  GearState,
  SectorDef,
} from '../data/types';
import type { DirtGrid } from './dirtGrid';

export interface GearUnlockEvent {
  gear: GearState;
  reward: number;
  chainCount: number;
}

export interface BoltExplodeEvent {
  bolt: BoltState;
  blastRadius: number;
  cellsCleared: number;
  reward: number;
  isChain: boolean;
  wasCritical: boolean;
}

export interface BoltBlowoutEvent {
  bolt: BoltState;
}

export interface PassiveTickEvent {
  gear: GearState;
  amount: number;
}

export class MechanismSim {
  sector: SectorDef;
  gears: GearState[] = [];
  gearMap: Map<string, GearState> = new Map();
  bolts: BoltState[] = [];
  conduitEnergy: number[] = [];

  private ratioCheckTimer = 0;
  private surgeCooldown = 6.5;

  constructor(sector: SectorDef) {
    this.sector = sector;
    this.reset(sector);
  }

  reset(sector: SectorDef): void {
    this.sector = sector;
    this.gears = sector.gears.map((g) => ({
      ...g,
      angle: Math.random() * Math.PI * 2,
      angularVel: 0,
      targetDir: 1,
      cleanRatio: 0,
      unlocked: false,
      powered: false,
      unlockFlash: 0,
      passiveTimer: Math.random() * 1.2,
      jammedByBolt: Boolean(g.lockedByBolt),
    }));
    this.gearMap = new Map(this.gears.map((g) => [g.id, g]));

    this.bolts = sector.bolts.map((b) => ({
      ...b,
      heat: 0,
      exploded: false,
      shake: 0,
      flash: 0,
      criticalTimer: 0,
      criticalMax: 6.5,
    }));

    this.conduitEnergy = sector.conduits.map(() => 0);
    this.ratioCheckTimer = 0;
    this.surgeCooldown = 5.5;
  }

  getUnlockedGearCount(): number {
    let count = 0;
    for (const g of this.gears) {
      if (g.unlocked) count++;
    }
    return count;
  }

  /**
   * Re-evaluates gear clean ratios and unlocks gears once cleanRatio >= threshold.
   */
  update(
    dt: number,
    dirt: DirtGrid,
    stats: ComputedStats,
    comboMult: number,
    allowPassive: boolean,
  ): {
    unlockedGears: GearUnlockEvent[];
    passiveTicks: PassiveTickEvent[];
    blowouts: BoltBlowoutEvent[];
    newCriticalBolt: BoltState | null;
  } {
    const unlockedGears: GearUnlockEvent[] = [];
    const passiveTicks: PassiveTickEvent[] = [];
    const blowouts: BoltBlowoutEvent[] = [];
    let newCriticalBolt: BoltState | null = null;

    this.ratioCheckTimer -= dt;
    const shouldCheckRatios = this.ratioCheckTimer <= 0;
    if (shouldCheckRatios) {
      this.ratioCheckTimer = 0.1;
    }

    let anyNewlyUnlocked = false;

    for (const g of this.gears) {
      if (g.lockedByBolt) {
        const lockBolt = this.bolts.find((b) => b.id === g.lockedByBolt);
        g.jammedByBolt = Boolean(lockBolt && !lockBolt.exploded);
      } else {
        g.jammedByBolt = false;
      }

      if (!g.unlocked && shouldCheckRatios) {
        g.cleanRatio = dirt.measureDiskCleanRatio(g.x, g.y, g.radius * 0.96);
        if (g.cleanRatio >= stats.gearUnlockThreshold && !g.jammedByBolt) {
          g.unlocked = true;
          g.unlockFlash = 1.0;
          anyNewlyUnlocked = true;

          // Clear remaining stubborn specks right on the unlocked gear so it shines!
          dirt.blastCircle(g.x, g.y, g.radius * 1.04, 12);

          // Resonance shockwave clears extra surrounding rust
          if (stats.turbineResonance > 0) {
            dirt.blastCircle(g.x, g.y, g.radius * (1.35 + stats.turbineResonance * 0.25), 99);
          }

          const reward = Math.round(
            g.reward * this.sector.rewardMult * stats.brassMultiplier * comboMult,
          );
          unlockedGears.push({
            gear: g,
            reward,
            chainCount: this.getUnlockedGearCount(),
          });
        }
      }

      if (g.unlockFlash > 0) {
        g.unlockFlash = Math.max(0, g.unlockFlash - dt * 1.9);
      }
    }

    if (anyNewlyUnlocked) {
      this.propagateTorque();
    }

    // Spin unlocked gears & tick passive brass generation
    for (const g of this.gears) {
      if (g.unlocked) {
        const baseSpeed = g.isTurbine ? 1.15 : 1.55 * (84 / g.radius);
        const torqueBoost = g.powered ? 1.45 : 0.75;
        const targetVel = g.targetDir * baseSpeed * torqueBoost;
        g.angularVel += (targetVel - g.angularVel) * Math.min(1, dt * 6.5);
        g.angle += g.angularVel * dt;

        if (allowPassive) {
          const tickInterval = g.powered ? 1.25 : 2.1;
          g.passiveTimer += dt;
          if (g.passiveTimer >= tickInterval) {
            g.passiveTimer -= tickInterval;
            const amt = Math.max(
              2,
              Math.round(
                (g.isTurbine ? 14 : 4) *
                  this.sector.rewardMult *
                  stats.gearPassiveMult *
                  stats.brassMultiplier *
                  (g.powered ? 1.5 : 1.0) *
                  comboMult,
              ),
            );
            passiveTicks.push({ gear: g, amount: amt });
          }
        }
      } else {
        g.angularVel *= 0.9;
      }
    }

    // Update turquoise energy conduits
    for (let i = 0; i < this.sector.conduits.length; i++) {
      const c = this.sector.conduits[i];
      const gA = this.gearMap.get(c.fromGear);
      const gB = this.gearMap.get(c.toGear);
      const active = Boolean(gA?.unlocked && gB?.unlocked);
      const target = active ? 1 : gA?.unlocked || gB?.unlocked ? 0.25 : 0;
      this.conduitEnergy[i] += (target - this.conduitEnergy[i]) * Math.min(1, dt * 4.5);
    }

    // Periodic Critical Valve Pressure Surges during active play
    if (allowPassive) {
      const hasCritical = this.bolts.some((b) => !b.exploded && b.criticalTimer > 0);
      if (!hasCritical) {
        this.surgeCooldown -= dt;
        if (this.surgeCooldown <= 0) {
          const candidates = this.bolts.filter((b) => !b.exploded);
          if (candidates.length > 0) {
            const pick = candidates[Math.floor(Math.random() * candidates.length)];
            pick.criticalMax = 6.5;
            pick.criticalTimer = pick.criticalMax;
            newCriticalBolt = pick;
          }
          this.surgeCooldown = 7.5;
        }
      }
    }

    // Cool down unheated bolts & tick critical valve countdown
    for (const b of this.bolts) {
      if (b.exploded) {
        if (b.flash > 0) b.flash = Math.max(0, b.flash - dt * 2.2);
        continue;
      }
      if (b.heat > 0) {
        b.heat = Math.max(0, b.heat - dt * 0.34);
      }
      if (b.criticalTimer > 0) {
        b.criticalTimer -= dt;
        if (b.criticalTimer <= 0) {
          b.criticalTimer = 0;
          // Blowout! Splatters viscous tar around the valve!
          dirt.splatterTar(b.x, b.y, 95, this.sector.crustToughness);
          blowouts.push({ bolt: b });
        }
      }
      b.shake = Math.max(b.heat / b.maxHeat, b.criticalTimer > 0 ? 0.65 : 0);
    }

    return { unlockedGears, passiveTicks, blowouts, newCriticalBolt };
  }

  /**
   * BFS across unlocked gears to assign alternating rotation directions and powered torque chains.
   */
  propagateTorque(): void {
    for (const g of this.gears) {
      g.powered = false;
    }

    const visited = new Set<string>();
    const queue: Array<{ gear: GearState; dir: number }> = [];

    // Prefer starting from drive gears if unlocked
    const seeds = this.gears.filter((g) => g.unlocked && g.isDrive);
    for (const s of seeds) {
      visited.add(s.id);
      s.targetDir = 1;
      s.powered = true;
      queue.push({ gear: s, dir: 1 });
    }

    while (queue.length > 0) {
      const { gear, dir } = queue.shift()!;
      for (const nId of gear.neighbors) {
        const nb = this.gearMap.get(nId);
        if (!nb || !nb.unlocked || visited.has(nb.id)) continue;
        visited.add(nb.id);
        nb.targetDir = -dir;
        nb.powered = true;
        queue.push({ gear: nb, dir: -dir });
      }
    }

    // Any remaining unlocked gears not yet connected to a drive still spin independently
    // and power each other if >= 2 are linked
    for (const g of this.gears) {
      if (!g.unlocked || visited.has(g.id)) continue;
      const component: GearState[] = [];
      const subQueue: Array<{ gear: GearState; dir: number }> = [{ gear: g, dir: 1 }];
      visited.add(g.id);
      g.targetDir = 1;
      while (subQueue.length > 0) {
        const { gear, dir } = subQueue.shift()!;
        component.push(gear);
        for (const nId of gear.neighbors) {
          const nb = this.gearMap.get(nId);
          if (!nb || !nb.unlocked || visited.has(nb.id)) continue;
          visited.add(nb.id);
          nb.targetDir = -dir;
          subQueue.push({ gear: nb, dir: -dir });
        }
      }
      if (component.length >= 2) {
        for (const cg of component) cg.powered = true;
      }
    }
  }

  /**
   * Heat any seized bolts within brush reach; returns explosions (including chain reactions).
   */
  heatBolts(
    wx: number,
    wy: number,
    reachRadius: number,
    dt: number,
    stats: ComputedStats,
    dirt: DirtGrid,
    comboMult: number,
    heatMultiplier = 1,
  ): { heatingAny: boolean; explosions: BoltExplodeEvent[] } {
    let heatingAny = false;
    const explosions: BoltExplodeEvent[] = [];

    for (const b of this.bolts) {
      if (b.exploded) continue;
      const d = Math.hypot(wx - b.x, wy - b.y);
      if (d <= reachRadius + b.radius) {
        heatingAny = true;
        b.heat += dt * stats.boltHeatRate * heatMultiplier;
        if (b.heat >= b.maxHeat) {
          this.detonateBolt(b, false, stats, dirt, comboMult, explosions);
        }
      }
    }

    return { heatingAny, explosions };
  }

  private detonateBolt(
    bolt: BoltState,
    isChain: boolean,
    stats: ComputedStats,
    dirt: DirtGrid,
    comboMult: number,
    outEvents: BoltExplodeEvent[],
  ): void {
    if (bolt.exploded) return;
    const wasCritical = bolt.criticalTimer > 0;
    bolt.exploded = true;
    bolt.heat = bolt.maxHeat;
    bolt.criticalTimer = 0;
    bolt.flash = 1.0;

    const blastRadius = stats.boltBlastRadius * (wasCritical ? 1.32 : 1.0);
    const cellsCleared = dirt.blastCircle(bolt.x, bolt.y, blastRadius, 99);
    const reward = Math.round(
      bolt.reward *
        this.sector.rewardMult *
        stats.brassMultiplier *
        comboMult *
        (isChain ? 1.35 : 1) *
        (wasCritical ? 1.8 : 1),
    );

    outEvents.push({
      bolt,
      blastRadius,
      cellsCleared,
      reward,
      isChain,
      wasCritical,
    });

    // Chain Steam Strike synergy: detonate nearby bolts!
    if (stats.chainSteamRadius > 0) {
      for (const other of this.bolts) {
        if (other.exploded) continue;
        const dist = Math.hypot(other.x - bolt.x, other.y - bolt.y);
        if (dist <= stats.chainSteamRadius) {
          this.detonateBolt(other, true, stats, dirt, comboMult, outEvents);
        }
      }
    }
  }
}
