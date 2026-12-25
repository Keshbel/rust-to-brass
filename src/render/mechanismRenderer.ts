import type { GearState, GaugeDef, PistonDef } from '../data/types';
import type { MechanismSim } from '../sim/mechanism';
import { createChassisBackdrop, drawRivet, METAL_PALETTES } from './textures';

export class MechanismRenderer {
  private backdrop: HTMLCanvasElement;

  constructor() {
    this.backdrop = createChassisBackdrop();
  }

  render(ctx: CanvasRenderingContext2D, mech: MechanismSim, time: number): void {
    // 1. Machined dark steel chassis
    ctx.drawImage(this.backdrop, 0, 0);

    // 2. Turquoise energy conduits & copper pipes underneath gears
    this.drawConduits(ctx, mech, time);

    // 3. Reciprocating brass pistons
    for (const p of mech.sector.pistons) {
      const linked = mech.gearMap.get(p.linkedGear);
      this.drawPiston(ctx, p, linked, time);
    }

    // 4. Pressure gauges
    for (const gauge of mech.sector.gauges) {
      const linked = mech.gearMap.get(gauge.linkedGear);
      this.drawGauge(ctx, gauge, linked, time);
    }

    // 5. Meshed metallic gears (draw larger/turbine gears slightly accented)
    for (const gear of mech.gears) {
      this.drawGear(ctx, gear, time);
    }
  }

  private drawConduits(
    ctx: CanvasRenderingContext2D,
    mech: MechanismSim,
    time: number,
  ): void {
    const conduits = mech.sector.conduits;
    for (let i = 0; i < conduits.length; i++) {
      const c = conduits[i];
      const energy = mech.conduitEnergy[i] ?? 0;
      if (c.points.length < 2) continue;

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Outer copper casing shadow
      ctx.beginPath();
      ctx.moveTo(c.points[0][0], c.points[0][1]);
      for (let k = 1; k < c.points.length; k++) {
        ctx.lineTo(c.points[k][0], c.points[k][1]);
      }
      ctx.strokeStyle = '#18110e';
      ctx.lineWidth = 18;
      ctx.stroke();

      // Metallic pipe wall
      ctx.strokeStyle = '#5c4227';
      ctx.lineWidth = 12;
      ctx.stroke();

      // Inner dark channel
      ctx.strokeStyle = '#132022';
      ctx.lineWidth = 6.5;
      ctx.stroke();

      // Glowing turquoise energy core when gears spin
      if (energy > 0.02) {
        ctx.save();
        ctx.strokeStyle = `rgba(56, 232, 216, ${0.25 + energy * 0.72})`;
        ctx.shadowColor = '#38e8d8';
        ctx.shadowBlur = 10 + energy * 16;
        ctx.lineWidth = 3.2 + energy * 2.2;
        ctx.stroke();

        // Animated flowing energy pulses
        ctx.setLineDash([12, 20]);
        ctx.lineDashOffset = -time * (75 + energy * 110);
        ctx.strokeStyle = `rgba(210, 255, 250, ${energy * 0.95})`;
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();
    }
  }

  private drawPiston(
    ctx: CanvasRenderingContext2D,
    p: PistonDef,
    gear: GearState | undefined,
    time: number,
  ): void {
    const phase = gear?.unlocked ? Math.sin(gear.angle * 2) : Math.sin(time * 0.3) * 0.04;
    const ext = p.stroke * (0.5 + 0.5 * phase);

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);

    // Cylinder housing
    const bodyGrad = ctx.createLinearGradient(0, -p.width * 0.6, 0, p.width * 0.6);
    bodyGrad.addColorStop(0, '#694624');
    bodyGrad.addColorStop(0.35, '#e2b25c');
    bodyGrad.addColorStop(0.7, '#9c6827');
    bodyGrad.addColorStop(1, '#3b2410');

    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(-10, -p.width * 0.55 + 4, p.length * 0.65, p.width * 1.1);

    ctx.fillStyle = bodyGrad;
    ctx.strokeStyle = '#2d1c0c';
    ctx.lineWidth = 2;
    ctx.fillRect(-10, -p.width * 0.55, p.length * 0.65, p.width * 1.1);
    ctx.strokeRect(-10, -p.width * 0.55, p.length * 0.65, p.width * 1.1);

    // Sliding steel rod
    const rodGrad = ctx.createLinearGradient(0, -p.width * 0.25, 0, p.width * 0.25);
    rodGrad.addColorStop(0, '#505b66');
    rodGrad.addColorStop(0.4, '#eef5fc');
    rodGrad.addColorStop(1, '#2f363d');
    ctx.fillStyle = rodGrad;
    ctx.fillRect(p.length * 0.5, -p.width * 0.24, p.length * 0.45 + ext, p.width * 0.48);

    // Rod end cap
    ctx.fillStyle = '#d9a441';
    ctx.fillRect(p.length * 0.92 + ext, -p.width * 0.4, 14, p.width * 0.8);

    // Turquoise pressure indicator slit
    if (gear?.unlocked) {
      ctx.fillStyle = '#38e8d8';
      ctx.shadowColor = '#38e8d8';
      ctx.shadowBlur = 10;
      ctx.fillRect(8, -3, p.length * 0.35, 6);
    }

    ctx.restore();
  }

  private drawGauge(
    ctx: CanvasRenderingContext2D,
    gauge: GaugeDef,
    gear: GearState | undefined,
    time: number,
  ): void {
    ctx.save();
    ctx.translate(gauge.x, gauge.y);

    // Drop shadow
    ctx.beginPath();
    ctx.arc(3, 5, gauge.radius + 4, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.fill();

    // Brass bezel
    const bezel = ctx.createLinearGradient(-gauge.radius, -gauge.radius, gauge.radius, gauge.radius);
    bezel.addColorStop(0, '#ffe39a');
    bezel.addColorStop(0.5, '#b87d2c');
    bezel.addColorStop(1, '#4c2f0d');
    ctx.beginPath();
    ctx.arc(0, 0, gauge.radius + 4, 0, Math.PI * 2);
    ctx.fillStyle = bezel;
    ctx.fill();

    // Dial face
    ctx.beginPath();
    ctx.arc(0, 0, gauge.radius - 2, 0, Math.PI * 2);
    ctx.fillStyle = gear?.unlocked ? '#162626' : '#1b1714';
    ctx.fill();

    // Tick marks
    ctx.strokeStyle = gear?.unlocked ? 'rgba(56, 232, 216, 0.7)' : 'rgba(230, 182, 85, 0.45)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 8; i++) {
      const a = Math.PI * 0.75 + (i / 8) * Math.PI * 1.5;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * (gauge.radius - 11), Math.sin(a) * (gauge.radius - 11));
      ctx.lineTo(Math.cos(a) * (gauge.radius - 5), Math.sin(a) * (gauge.radius - 5));
      ctx.stroke();
    }

    // Needle
    const pressure = gear?.unlocked
      ? 0.78 + Math.sin(time * 9 + gauge.x) * 0.08
      : 0.1 + (gear?.cleanRatio ?? 0) * 0.45;
    const needleAngle = Math.PI * 0.75 + pressure * Math.PI * 1.5;
    ctx.strokeStyle = gear?.unlocked ? '#38e8d8' : '#e05336';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(
      Math.cos(needleAngle) * (gauge.radius - 10),
      Math.sin(needleAngle) * (gauge.radius - 10),
    );
    ctx.stroke();

    drawRivet(ctx, 0, 0, 5);
    ctx.restore();
  }

  private drawGear(ctx: CanvasRenderingContext2D, g: GearState, time: number): void {
    const pal = METAL_PALETTES[g.tone];
    const outerR = g.radius;
    const rootR = g.radius - (g.isTurbine ? 13 : 10);
    const innerRimR = rootR * 0.76;
    const hubR = rootR * 0.3;

    ctx.save();
    ctx.translate(g.x, g.y);

    // Ambient powered glow under unlocked gear
    if (g.unlocked) {
      ctx.save();
      const pulse = 0.55 + Math.sin(time * 4 + g.x * 0.02) * 0.15;
      const glow = ctx.createRadialGradient(0, 0, innerRimR * 0.5, 0, 0, outerR + 18);
      glow.addColorStop(0, g.powered ? `rgba(56, 232, 216, ${0.28 * pulse})` : 'rgba(255, 216, 118, 0.18)');
      glow.addColorStop(1, 'rgba(56, 232, 216, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, outerR + 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Cast shadow
    ctx.save();
    ctx.translate(4, 7);
    ctx.rotate(g.angle);
    this.traceGearTeethPath(ctx, g.teeth, rootR, outerR);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
    ctx.fill();
    ctx.restore();

    ctx.rotate(g.angle);

    // Main gear body with metallic directional gradient
    const metalGrad = ctx.createLinearGradient(-outerR, -outerR, outerR, outerR);
    metalGrad.addColorStop(0, pal.light);
    metalGrad.addColorStop(0.32, pal.mid);
    metalGrad.addColorStop(0.68, pal.dark);
    metalGrad.addColorStop(1, pal.mid);

    this.traceGearTeethPath(ctx, g.teeth, rootR, outerR);
    ctx.fillStyle = metalGrad;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(25, 14, 6, 0.75)';
    ctx.stroke();

    // Inner recessed bevel ring
    ctx.beginPath();
    ctx.arc(0, 0, rootR - 3, 0, Math.PI * 2);
    ctx.strokeStyle = pal.spec;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Cutout spokes / turbine blades
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, innerRimR, 0, Math.PI * 2);
    ctx.fillStyle = '#18120e';
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.65)';
    ctx.lineWidth = 3;
    ctx.stroke();

    if (g.isTurbine) {
      // Swept curved turbine blades!
      for (let i = 0; i < g.spokes; i++) {
        const a = (i / g.spokes) * Math.PI * 2;
        ctx.save();
        ctx.rotate(a);
        ctx.beginPath();
        ctx.moveTo(hubR * 0.8, -7);
        ctx.quadraticCurveTo(innerRimR * 0.58, -22, innerRimR + 2, -6);
        ctx.lineTo(innerRimR + 2, 7);
        ctx.quadraticCurveTo(innerRimR * 0.55, -8, hubR * 0.8, 7);
        ctx.closePath();
        ctx.fillStyle = metalGrad;
        ctx.fill();
        ctx.strokeStyle = pal.rim;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }
    } else {
      // Classic clockwork spokes
      const spokeW = Math.max(7, g.radius * 0.13);
      for (let i = 0; i < g.spokes; i++) {
        const a = (i / g.spokes) * Math.PI * 2;
        ctx.save();
        ctx.rotate(a);
        ctx.fillStyle = metalGrad;
        ctx.fillRect(hubR - 2, -spokeW * 0.5, innerRimR - hubR + 5, spokeW);
        ctx.strokeStyle = pal.spec;
        ctx.lineWidth = 1;
        ctx.strokeRect(hubR - 2, -spokeW * 0.5, innerRimR - hubR + 5, spokeW);
        ctx.restore();
      }
    }
    ctx.restore();

    // Rim rivets
    const rivetCount = Math.max(6, g.spokes * 2);
    const rivetRingR = (rootR + innerRimR) * 0.5;
    for (let i = 0; i < rivetCount; i++) {
      const a = (i / rivetCount) * Math.PI * 2;
      drawRivet(ctx, Math.cos(a) * rivetRingR, Math.sin(a) * rivetRingR, 2.7);
    }

    // Center hub
    const hubGrad = ctx.createRadialGradient(-hubR * 0.3, -hubR * 0.3, 2, 0, 0, hubR);
    hubGrad.addColorStop(0, pal.rim);
    hubGrad.addColorStop(0.55, pal.mid);
    hubGrad.addColorStop(1, pal.dark);
    ctx.beginPath();
    ctx.arc(0, 0, hubR, 0, Math.PI * 2);
    ctx.fillStyle = hubGrad;
    ctx.fill();
    ctx.strokeStyle = '#24160a';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Center axle core (glows cyan when powered!)
    ctx.beginPath();
    ctx.arc(0, 0, hubR * 0.44, 0, Math.PI * 2);
    if (g.unlocked) {
      ctx.fillStyle = g.powered ? '#38e8d8' : '#ffd876';
      ctx.shadowColor = g.powered ? '#38e8d8' : '#ffd876';
      ctx.shadowBlur = 12;
    } else {
      ctx.fillStyle = '#2c231c';
    }
    ctx.fill();
    ctx.shadowBlur = 0;

    // Unlock flash burst ring
    if (g.unlockFlash > 0) {
      ctx.beginPath();
      ctx.arc(0, 0, outerR * (1 + (1 - g.unlockFlash) * 0.35), 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 240, 165, ${g.unlockFlash})`;
      ctx.lineWidth = 6 * g.unlockFlash;
      ctx.stroke();
    }

    ctx.restore();
  }

  private traceGearTeethPath(
    ctx: CanvasRenderingContext2D,
    teeth: number,
    rootR: number,
    outerR: number,
  ): void {
    const step = (Math.PI * 2) / teeth;
    ctx.beginPath();
    for (let i = 0; i < teeth; i++) {
      const a0 = i * step;
      const a1 = a0 + step * 0.18;
      const a2 = a0 + step * 0.32;
      const a3 = a0 + step * 0.68;
      const a4 = a0 + step * 0.82;

      if (i === 0) {
        ctx.moveTo(Math.cos(a0) * rootR, Math.sin(a0) * rootR);
      } else {
        ctx.lineTo(Math.cos(a0) * rootR, Math.sin(a0) * rootR);
      }
      ctx.lineTo(Math.cos(a1) * rootR, Math.sin(a1) * rootR);
      ctx.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
      ctx.lineTo(Math.cos(a3) * outerR, Math.sin(a3) * outerR);
      ctx.lineTo(Math.cos(a4) * rootR, Math.sin(a4) * rootR);
    }
    ctx.closePath();
  }
}
