import { DirtType, WORLD_HEIGHT, WORLD_WIDTH } from '../data/types';
import { GRID_COLS, GRID_ROWS, type DirtGrid } from '../sim/dirtGrid';

/**
 * Renders the high-resolution crust/dirt grid onto an offscreen canvas with procedural
 * grain and 3D beveled crust edges where rust borders freshly exposed brass.
 */
export class DirtRenderer {
  private offscreen: HTMLCanvasElement;
  private offCtx: CanvasRenderingContext2D;
  private imageData: ImageData;
  private pixels: Uint8ClampedArray;

  constructor() {
    this.offscreen = document.createElement('canvas');
    this.offscreen.width = GRID_COLS;
    this.offscreen.height = GRID_ROWS;
    this.offCtx = this.offscreen.getContext('2d')!;
    this.imageData = this.offCtx.createImageData(GRID_COLS, GRID_ROWS);
    this.pixels = this.imageData.data;
  }

  syncFromGrid(grid: DirtGrid): void {
    if (!grid.hasDirtyRegion) return;

    const minX = grid.dirtyMinX;
    const minY = grid.dirtyMinY;
    const maxX = grid.dirtyMaxX;
    const maxY = grid.dirtyMaxY;
    const cols = grid.cols;
    const rows = grid.rows;
    const types = grid.types;
    const hp = grid.hp;
    const maxHp = grid.maxHp;
    const grain = grid.grain;
    const data = this.pixels;

    for (let cy = minY; cy <= maxY; cy++) {
      const rowOff = cy * cols;
      for (let cx = minX; cx <= maxX; cx++) {
        const idx = rowOff + cx;
        const p = idx * 4;
        const t = types[idx] as DirtType;

        if (t === DirtType.Clean) {
          data[p + 3] = 0;
          continue;
        }

        const ratio = maxHp[idx] > 0 ? Math.max(0.15, Math.min(1, hp[idx] / maxHp[idx])) : 1;
        const g = grain[idx]; // 0..255 procedural micro-grain

        // Detect edge next to clean metal for tactile 3D rust crust rim
        const leftClean = cx > 0 && types[idx - 1] === DirtType.Clean;
        const topClean = cy > 0 && types[idx - cols] === DirtType.Clean;
        const rightClean = cx < cols - 1 && types[idx + 1] === DirtType.Clean;
        const botClean = cy < rows - 1 && types[idx + cols] === DirtType.Clean;
        const isEdge = leftClean || topClean || rightClean || botClean;

        if (t === DirtType.Dust) {
          // Soft warm matte ochre-grey dust
          const n = (g - 128) * 0.14;
          data[p] = clampByte(116 + n);
          data[p + 1] = clampByte(102 + n * 0.9);
          data[p + 2] = clampByte(86 + n * 0.8);
          data[p + 3] = clampByte(145 + ratio * 70);
        } else if (t === DirtType.Rust) {
          // 3-stage tactile rust: thick dark iron-brown -> bright oxide -> thin scraped patina
          const fleck = g > 218 ? 42 : g < 40 ? -24 : (g - 128) * 0.24;
          let r = 82 + fleck;
          let gr = 36 + fleck * 0.55;
          let b = 21 + fleck * 0.28;

          if (ratio < 0.65 && ratio >= 0.32) {
            // Stage 2: scraped warm orange oxide
            r += 48;
            gr += 24;
            b += 6;
          } else if (ratio < 0.32) {
            // Stage 3: thin golden-brown patina right before shiny brass breaks through
            r += 86;
            gr += 58;
            b += 18;
          }

          if (isEdge) {
            if (topClean || leftClean) {
              r += 28;
              gr += 16;
              b += 8;
            } else {
              r *= 0.58;
              gr *= 0.58;
              b *= 0.58;
            }
          }

          data[p] = clampByte(r);
          data[p + 1] = clampByte(gr);
          data[p + 2] = clampByte(b);
          data[p + 3] = clampByte(ratio < 0.32 ? 175 + ratio * 180 : 226 + ratio * 29);
        } else if (t === DirtType.Armored) {
          // Hardened metallic gunmetal-slag scale with bright crystal flecks
          const glint = g > 224 ? 68 : g < 45 ? -20 : (g - 128) * 0.16;
          let r = 64 + glint + (1 - ratio) * 45;
          let gr = 68 + glint + (1 - ratio) * 32;
          let b = 78 + glint * 1.15 + (1 - ratio) * 20;
          if (isEdge) {
            r += 34;
            gr += 38;
            b += 46;
          }
          data[p] = clampByte(r);
          data[p + 1] = clampByte(gr);
          data[p + 2] = clampByte(b);
          data[p + 3] = clampByte(242);
        } else {
          // DirtType.Tar: heavy dark glossy caked oil/tar
          const sheen = g > 226 ? 42 : (g - 128) * 0.08;
          let r = 18 + sheen;
          let gr = 20 + sheen * 1.15;
          let b = 27 + sheen * 1.45;
          if (isEdge) {
            r += 16;
            gr += 14;
            b += 12;
          }
          data[p] = clampByte(r);
          data[p + 1] = clampByte(gr);
          data[p + 2] = clampByte(b);
          data[p + 3] = clampByte(238 + ratio * 17);
        }
      }
    }

    this.offCtx.putImageData(
      this.imageData,
      0,
      0,
      minX,
      minY,
      maxX - minX + 1,
      maxY - minY + 1,
    );
    grid.clearDirtyFlag();
  }

  render(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.offscreen, 0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    ctx.restore();
  }
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}
