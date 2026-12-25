import {
  WORLD_HEIGHT,
  WORLD_WIDTH,
  type ComputedStats,
  type PolishBot,
} from '../data/types';
import type { DirtGrid } from './dirtGrid';
import type { MechanismSim } from './mechanism';

export interface BotGrindPing {
  x: number;
  y: number;
  cellsCleared: number;
  hitRust: boolean;
}

export class BotSwarmSim {
  bots: PolishBot[] = [];

  syncCount(targetCount: number, originX: number, originY: number): void {
    while (this.bots.length < targetCount) {
      const idx = this.bots.length;
      const angle = (idx / Math.max(1, targetCount)) * Math.PI * 2;
      const x = originX + Math.cos(angle) * 28;
      const y = originY + Math.sin(angle) * 28;
      this.bots.push({
        id: idx,
        x,
        y,
        vx: 0,
        vy: 0,
        angle,
        spinAngle: 0,
        targetX: x,
        targetY: y,
        retargetTimer: 0.1 + Math.random() * 0.35,
        sparkTimer: 0,
      });
    }
    if (this.bots.length > targetCount) {
      this.bots.length = targetCount;
    }
  }

  reset(targetCount: number, originX: number, originY: number): void {
    this.bots = [];
    this.syncCount(targetCount, originX, originY);
  }

  update(
    dt: number,
    dirt: DirtGrid,
    mech: MechanismSim,
    stats: ComputedStats,
    comboMult: number,
  ): {
    pings: BotGrindPing[];
    boltExplosions: ReturnType<MechanismSim['heatBolts']>['explosions'];
  } {
    const pings: BotGrindPing[] = [];
    const boltExplosions: ReturnType<MechanismSim['heatBolts']>['explosions'] = [];

    for (let i = 0; i < this.bots.length; i++) {
      const bot = this.bots[i];
      bot.spinAngle += dt * 7.5;
      bot.retargetTimer -= dt;
      bot.sparkTimer -= dt;

      const distToTarget = Math.hypot(bot.targetX - bot.x, bot.targetY - bot.y);
      if (bot.retargetTimer <= 0 || distToTarget < 14) {
        bot.retargetTimer = 0.55 + Math.random() * 0.45;
        let foundTarget = false;

        // Optional bolt-hunter behavior
        if (stats.botHuntBolts) {
          let bestDist = Infinity;
          for (const b of mech.bolts) {
            if (b.exploded) continue;
            const d = Math.hypot(b.x - bot.x, b.y - bot.y);
            if (d < bestDist) {
              bestDist = d;
              bot.targetX = b.x;
              bot.targetY = b.y;
              foundTarget = true;
            }
          }
        }

        if (!foundTarget) {
          const pt = dirt.findNearestDirtyPoint(bot.x, bot.y);
          if (pt) {
            bot.targetX = pt.x + (Math.random() - 0.5) * 26;
            bot.targetY = pt.y + (Math.random() - 0.5) * 26;
          } else {
            bot.targetX = 120 + Math.random() * (WORLD_WIDTH - 240);
            bot.targetY = 120 + Math.random() * (WORLD_HEIGHT - 240);
          }
        }
      }

      // Steer smoothly toward target + gentle separation from other bots
      let dx = bot.targetX - bot.x;
      let dy = bot.targetY - bot.y;
      const len = Math.hypot(dx, dy) || 1;
      dx /= len;
      dy /= len;

      for (let j = 0; j < this.bots.length; j++) {
        if (i === j) continue;
        const other = this.bots[j];
        const sx = bot.x - other.x;
        const sy = bot.y - other.y;
        const sd = Math.hypot(sx, sy);
        if (sd > 0.01 && sd < 34) {
          const push = (34 - sd) / 34;
          dx += (sx / sd) * push * 0.85;
          dy += (sy / sd) * push * 0.85;
        }
      }

      const norm = Math.hypot(dx, dy) || 1;
      const desiredVx = (dx / norm) * stats.botSpeed;
      const desiredVy = (dy / norm) * stats.botSpeed;

      bot.vx += (desiredVx - bot.vx) * Math.min(1, dt * 5.2);
      bot.vy += (desiredVy - bot.vy) * Math.min(1, dt * 5.2);
      bot.x = Math.max(24, Math.min(WORLD_WIDTH - 24, bot.x + bot.vx * dt));
      bot.y = Math.max(24, Math.min(WORLD_HEIGHT - 24, bot.y + bot.vy * dt));
      bot.angle = Math.atan2(bot.vy, bot.vx);

      // Grind dirt under bot
      const res = dirt.grindCircle(
        bot.x,
        bot.y,
        stats.botRadius,
        dt,
        stats.botPower * 3.2,
        stats.botPower * 1.35,
        stats.botPower * 0.65,
        stats.botPower * 0.35,
        false,
      );

      if (res.cellsCleared > 0 || (res.damageDealt > 0.02 && bot.sparkTimer <= 0)) {
        if (bot.sparkTimer <= 0) bot.sparkTimer = 0.09;
        pings.push({
          x: bot.x,
          y: bot.y,
          cellsCleared: res.cellsCleared,
          hitRust: res.hitRust > 0 || res.hitTar > 0,
        });
      }

      // If bot has bolt hunter, heat nearby bolts too
      if (stats.botHuntBolts) {
        const heatRes = mech.heatBolts(
          bot.x,
          bot.y,
          stats.botRadius + 6,
          dt,
          stats,
          dirt,
          comboMult,
          0.65,
        );
        if (heatRes.explosions.length > 0) {
          boltExplosions.push(...heatRes.explosions);
        }
      }
    }

    return { pings, boltExplosions };
  }
}
