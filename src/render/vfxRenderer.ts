import type {
  BoltState,
  FloatingText,
  GearState,
  Particle,
  PolishBot,
  ShavingPickup,
} from '../data/types';

export class VfxRenderer {
  renderGearProgressHints(
    ctx: CanvasRenderingContext2D,
    gears: GearState[],
    bolts: BoltState[],
    threshold: number,
  ): void {
    for (const g of gears) {
      if (g.unlocked) continue;

      // If gear is clamped by a seized bolt, draw a clear red lock tether to that bolt
      if (g.jammedByBolt && g.lockedByBolt) {
        const bolt = bolts.find((b) => b.id === g.lockedByBolt);
        if (bolt && !bolt.exploded) {
          ctx.save();
          ctx.setLineDash([6, 6]);
          ctx.strokeStyle = 'rgba(255, 86, 54, 0.72)';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(g.x, g.y);
          ctx.lineTo(bolt.x, bolt.y);
          ctx.stroke();
          ctx.restore();
        }
      }

      if (g.cleanRatio < 0.14) continue;
      const pct = Math.min(1, g.cleanRatio / threshold);
      ctx.save();
      ctx.beginPath();
      ctx.arc(g.x, g.y, g.radius + 7, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
      ctx.strokeStyle = g.jammedByBolt
        ? 'rgba(255, 93, 59, 0.9)'
        : pct > 0.78
          ? 'rgba(56, 232, 216, 0.95)'
          : 'rgba(255, 224, 138, 0.68)';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.stroke();

      if (g.jammedByBolt && pct >= 0.95) {
        ctx.font = '800 11px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ff6d4d';
        ctx.fillText('ЗАЖАТА БОЛТОМ!', g.x, g.y - g.radius - 12);
      }
      ctx.restore();
    }
  }

  renderBolts(ctx: CanvasRenderingContext2D, bolts: BoltState[], time: number): void {
    for (const b of bolts) {
      if (b.exploded) {
        if (b.flash > 0) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.radius + (1 - b.flash) * 95, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(255, 226, 150, ${b.flash * 0.85})`;
          ctx.lineWidth = 6 * b.flash;
          ctx.stroke();
          ctx.restore();
        }
        continue;
      }

      const heatRatio = Math.min(1, b.heat / b.maxHeat);
      const jitterX = heatRatio > 0.05 ? (Math.random() - 0.5) * 4.5 * heatRatio : 0;
      const jitterY = heatRatio > 0.05 ? (Math.random() - 0.5) * 4.5 * heatRatio : 0;
      const pulse = 0.65 + Math.sin(time * (4 + heatRatio * 14)) * 0.35;

      ctx.save();
      ctx.translate(b.x + jitterX, b.y + jitterY);

      // Warning red-orange aura so player spots seized valves even through rust!
      const auraR = b.radius + 10 + heatRatio * 12;
      const aura = ctx.createRadialGradient(0, 0, b.radius * 0.4, 0, 0, auraR);
      aura.addColorStop(0, `rgba(255, 86, 40, ${0.38 + heatRatio * 0.45})`);
      aura.addColorStop(1, 'rgba(255, 60, 20, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, auraR, 0, Math.PI * 2);
      ctx.fill();

      // Hex bolt head
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
        const px = Math.cos(a) * b.radius;
        const py = Math.sin(a) * b.radius;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();

      const rCol = Math.round(145 + heatRatio * 110);
      const gCol = Math.round(36 + heatRatio * 120);
      const bCol = Math.round(24 + heatRatio * 35);
      ctx.fillStyle = `rgb(${rCol}, ${gCol}, ${bCol})`;
      ctx.fill();
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = heatRatio > 0.5 ? '#ffe08a' : `rgba(255, 110, 68, ${0.65 + pulse * 0.35})`;
      ctx.stroke();

      // Valve cross-slot
      ctx.strokeStyle = heatRatio > 0.5 ? '#fff3c4' : '#3a140c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-b.radius * 0.45, 0);
      ctx.lineTo(b.radius * 0.45, 0);
      ctx.moveTo(0, -b.radius * 0.45);
      ctx.lineTo(0, b.radius * 0.45);
      ctx.stroke();

      // Urgent Critical Valve Pressure Surge ring!
      if (b.criticalTimer > 0) {
        const critRatio = b.criticalTimer / Math.max(0.1, b.criticalMax);
        const beaconR = b.radius + 14 + Math.sin(time * 16) * 4;
        ctx.beginPath();
        ctx.arc(0, 0, beaconR, -Math.PI / 2, -Math.PI / 2 + critRatio * Math.PI * 2);
        ctx.strokeStyle = critRatio < 0.35 ? '#ff3b2f' : '#ffe066';
        ctx.lineWidth = 4.2;
        ctx.stroke();

        ctx.font = '900 11px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffe066';
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        ctx.lineWidth = 3;
        const label = `СБРОС ${b.criticalTimer.toFixed(1)}с (+4.5с)`;
        ctx.strokeText(label, 0, -beaconR - 8);
        ctx.fillText(label, 0, -beaconR - 8);
      }

      // Heat progress ring
      if (heatRatio > 0.02) {
        ctx.beginPath();
        ctx.arc(0, 0, b.radius + 6, -Math.PI / 2, -Math.PI / 2 + heatRatio * Math.PI * 2);
        ctx.strokeStyle = heatRatio > 0.72 ? '#fff4b8' : '#ff6b35';
        ctx.lineWidth = 3.5;
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  renderBots(ctx: CanvasRenderingContext2D, bots: PolishBot[]): void {
    for (const bot of bots) {
      ctx.save();
      ctx.translate(bot.x, bot.y);

      // Soft shadow
      ctx.beginPath();
      ctx.arc(2, 4, 15, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
      ctx.fill();

      // Spinning outer brass brush ring
      ctx.save();
      ctx.rotate(bot.spinAngle);
      ctx.strokeStyle = '#ffdf85';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, 15.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Round brass chassis
      const dome = ctx.createRadialGradient(-4, -4, 2, 0, 0, 13);
      dome.addColorStop(0, '#fff0b3');
      dome.addColorStop(0.55, '#d69a38');
      dome.addColorStop(1, '#5e3c11');
      ctx.beginPath();
      ctx.arc(0, 0, 13, 0, Math.PI * 2);
      ctx.fillStyle = dome;
      ctx.fill();
      ctx.strokeStyle = '#2b1a09';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      // Glowing turquoise optical sensor facing movement direction
      ctx.rotate(bot.angle);
      ctx.beginPath();
      ctx.arc(6.5, 0, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = '#38e8d8';
      ctx.shadowColor = '#38e8d8';
      ctx.shadowBlur = 8;
      ctx.fill();

      ctx.restore();
    }
  }

  renderParticles(ctx: CanvasRenderingContext2D, particles: Particle[]): void {
    for (const p of particles) {
      const t = Math.max(0, p.life / p.maxLife);
      if (p.kind === 'arc' && p.tx !== undefined && p.ty !== undefined) {
        ctx.save();
        ctx.strokeStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 12;
        ctx.globalAlpha = t;
        ctx.lineWidth = 2.6 * t + 0.8;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        const midX = (p.x + p.tx) * 0.5 + (Math.random() - 0.5) * 26;
        const midY = (p.y + p.ty) * 0.5 + (Math.random() - 0.5) * 26;
        ctx.lineTo(midX, midY);
        ctx.lineTo(p.tx, p.ty);
        ctx.stroke();
        ctx.restore();
      } else if (p.kind === 'ring') {
        const radius = p.size * (1 - t * 0.82);
        ctx.save();
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(2, radius), 0, Math.PI * 2);
        ctx.strokeStyle = p.color;
        ctx.globalAlpha = t * 0.85;
        ctx.lineWidth = 3.5 * t + 1;
        ctx.stroke();
        ctx.restore();
      } else if (p.kind === 'spark') {
        ctx.save();
        ctx.strokeStyle = p.color;
        ctx.globalAlpha = t;
        ctx.lineWidth = p.size;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.032, p.y - p.vy * 0.032);
        ctx.stroke();
        ctx.restore();
      } else if (p.kind === 'steam') {
        ctx.save();
        ctx.globalAlpha = t * 0.42;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1.6 - t * 0.6), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        // flake / dust / tar
        ctx.save();
        ctx.globalAlpha = t;
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
        ctx.restore();
      }
    }
  }

  renderShavings(ctx: CanvasRenderingContext2D, shavings: ShavingPickup[]): void {
    for (const s of shavings) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.life * 8);
      ctx.fillStyle = '#ffe48c';
      ctx.shadowColor = '#f5b841';
      ctx.shadowBlur = 7;
      ctx.beginPath();
      ctx.moveTo(0, -s.size);
      ctx.lineTo(s.size * 0.72, 0);
      ctx.lineTo(0, s.size);
      ctx.lineTo(-s.size * 0.72, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  renderFloatingTexts(ctx: CanvasRenderingContext2D, texts: FloatingText[]): void {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const ft of texts) {
      const t = Math.max(0, ft.life / ft.maxLife);
      ctx.globalAlpha = Math.min(1, t * 1.6);
      ctx.font = `900 ${Math.round(16 * ft.scale)}px "Segoe UI", system-ui, sans-serif`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(12, 8, 6, 0.85)';
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.restore();
  }

  renderCursorTool(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    active: boolean,
    isGrinding: boolean,
    time: number,
    laserProgress: number,
    heat: number,
    isTurbo: boolean,
    overheated: boolean,
  ): void {
    const inSweetSpot = !overheated && heat >= 0.65 && heat <= 0.94;
    ctx.save();
    ctx.translate(x, y);

    // Sweet-spot overdrive aura
    if (inSweetSpot) {
      const aura = ctx.createRadialGradient(0, 0, radius * 0.3, 0, 0, radius * 1.35);
      aura.addColorStop(0, 'rgba(255, 224, 120, 0.28)');
      aura.addColorStop(1, 'rgba(56, 232, 216, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, radius * 1.35, 0, Math.PI * 2);
      ctx.fill();
    }

    // Outer work radius ring
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.strokeStyle = overheated
      ? 'rgba(255, 72, 52, 0.9)'
      : inSweetSpot
        ? '#ffe580'
        : isTurbo
          ? 'rgba(255, 190, 82, 0.95)'
          : isGrinding
            ? 'rgba(255, 224, 138, 0.75)'
            : active
              ? 'rgba(56, 232, 216, 0.45)'
              : 'rgba(255, 224, 138, 0.35)';
    ctx.lineWidth = inSweetSpot || isTurbo ? 3 : 1.8;
    ctx.stroke();

    // Rotating wire-brush ticks
    ctx.save();
    ctx.rotate(time * (overheated ? 1 : isTurbo ? 24 : isGrinding ? 11 : 3.5));
    ctx.setLineDash([6, 7]);
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.78, 0, Math.PI * 2);
    ctx.strokeStyle = overheated
      ? 'rgba(255, 85, 65, 0.5)'
      : inSweetSpot
        ? '#38e8d8'
        : isTurbo
          ? 'rgba(255, 186, 73, 0.9)'
          : 'rgba(230, 182, 85, 0.35)';
    ctx.lineWidth = isTurbo ? 2.6 : 1.8;
    ctx.stroke();
    ctx.restore();

    // Heat / Overdrive circular gauge outside brush
    if (heat > 0.02 || overheated) {
      const gaugeR = radius + 6;
      const startA = Math.PI * 0.75;
      const totalSpan = Math.PI * 1.5;

      // Track
      ctx.beginPath();
      ctx.arc(0, 0, gaugeR, startA, startA + totalSpan);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Sweet spot zone marker (65%..94%)
      ctx.beginPath();
      ctx.arc(0, 0, gaugeR, startA + totalSpan * 0.65, startA + totalSpan * 0.94);
      ctx.strokeStyle = 'rgba(56, 232, 216, 0.55)';
      ctx.lineWidth = 5;
      ctx.stroke();

      // Active heat fill
      ctx.beginPath();
      ctx.arc(0, 0, gaugeR, startA, startA + totalSpan * Math.min(1, heat));
      ctx.strokeStyle = overheated ? '#ff4636' : inSweetSpot ? '#38e8d8' : '#ffb84d';
      ctx.lineWidth = 4;
      ctx.stroke();
    }

    // Laser ring charge arc if unlocked
    if (laserProgress > 0) {
      ctx.beginPath();
      ctx.arc(0, 0, radius + 12, -Math.PI / 2, -Math.PI / 2 + laserProgress * Math.PI * 2);
      ctx.strokeStyle = 'rgba(56, 232, 216, 0.72)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Center brass nozzle dot
    ctx.beginPath();
    ctx.arc(0, 0, isTurbo ? 5.2 : 4, 0, Math.PI * 2);
    ctx.fillStyle = overheated ? '#ff4b3a' : inSweetSpot ? '#38e8d8' : '#ffe28a';
    ctx.fill();

    // Compact prompt under cursor when in Sweet Spot or Overheated
    if (overheated) {
      ctx.font = '900 10px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ff5a47';
      ctx.fillText('ПЕРЕГРЕВ!', 0, radius + 22);
    } else if (inSweetSpot && isTurbo) {
      ctx.font = '900 10px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#38e8d8';
      ctx.fillText('ОТПУСТИ → ПАР-УДАР!', 0, radius + 22);
    }

    ctx.restore();
  }
}
