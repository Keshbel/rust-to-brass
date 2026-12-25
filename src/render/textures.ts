import { WORLD_HEIGHT, WORLD_WIDTH, type MetalTone } from '../data/types';

export interface MetalPalette {
  light: string;
  mid: string;
  dark: string;
  rim: string;
  spec: string;
}

export const METAL_PALETTES: Record<MetalTone, MetalPalette> = {
  brass: {
    light: '#ffe494',
    mid: '#d9a441',
    dark: '#754e16',
    rim: '#ffefb8',
    spec: 'rgba(255, 246, 204, 0.55)',
  },
  copper: {
    light: '#f5a978',
    mid: '#c76938',
    dark: '#632914',
    rim: '#ffc9a6',
    spec: 'rgba(255, 224, 196, 0.48)',
  },
  gold: {
    light: '#fff0ad',
    mid: '#eab949',
    dark: '#8a5d14',
    rim: '#fff7d1',
    spec: 'rgba(255, 250, 220, 0.65)',
  },
  steel: {
    light: '#d5dde6',
    mid: '#8795a6',
    dark: '#3b4450',
    rim: '#eef4fa',
    spec: 'rgba(240, 248, 255, 0.45)',
  },
};

/**
 * Generates a richly detailed offscreen steel/brass chassis backdrop once at startup.
 */
export function createChassisBackdrop(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = WORLD_WIDTH;
  canvas.height = WORLD_HEIGHT;
  const ctx = canvas.getContext('2d')!;

  // Deep machined dark bronze-steel base
  const bgGrad = ctx.createRadialGradient(
    WORLD_WIDTH * 0.5,
    WORLD_HEIGHT * 0.48,
    80,
    WORLD_WIDTH * 0.5,
    WORLD_HEIGHT * 0.5,
    WORLD_WIDTH * 0.7,
  );
  bgGrad.addColorStop(0, '#2a221c');
  bgGrad.addColorStop(0.55, '#1b1613');
  bgGrad.addColorStop(1, '#100d0c');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

  // Subtle brushed metal micro-lines
  ctx.strokeStyle = 'rgba(255, 224, 150, 0.024)';
  ctx.lineWidth = 1;
  for (let y = 0; y < WORLD_HEIGHT; y += 4) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(WORLD_WIDTH, y);
    ctx.stroke();
  }

  // Machined plate seams
  const cols = 4;
  const rows = 3;
  const pw = WORLD_WIDTH / cols;
  const ph = WORLD_HEIGHT / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * pw;
      const y = r * ph;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.5)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 2, y + 2, pw - 4, ph - 4);
      ctx.strokeStyle = 'rgba(235, 195, 110, 0.08)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 4, y + 4, pw - 8, ph - 8);

      // Corner brass rivets
      const inset = 14;
      const corners: Array<[number, number]> = [
        [x + inset, y + inset],
        [x + pw - inset, y + inset],
        [x + inset, y + ph - inset],
        [x + pw - inset, y + ph - inset],
      ];
      for (const [rx, ry] of corners) {
        drawRivet(ctx, rx, ry, 4.2);
      }
    }
  }

  // Outer brass frame border
  ctx.strokeStyle = 'rgba(217, 164, 65, 0.24)';
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, WORLD_WIDTH - 20, WORLD_HEIGHT - 20);

  return canvas;
}

export function drawRivet(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.arc(x, y, r + 1.2, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
  ctx.fill();

  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
  g.addColorStop(0, '#ffe39a');
  g.addColorStop(0.55, '#b68334');
  g.addColorStop(1, '#4c3211');
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();
}
