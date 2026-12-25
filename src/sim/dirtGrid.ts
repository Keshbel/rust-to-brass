import { DirtType, WORLD_HEIGHT, WORLD_WIDTH, type SectorDef } from '../data/types';

export const GRID_CELL_SIZE = 5;
export const GRID_COLS = Math.ceil(WORLD_WIDTH / GRID_CELL_SIZE); // 256
export const GRID_ROWS = Math.ceil(WORLD_HEIGHT / GRID_CELL_SIZE); // 152

export interface GrindResult {
  cellsCleared: number;
  damageDealt: number;
  dominantType: DirtType;
  hitRust: number;
  hitTar: number;
  hitDust: number;
  hitArmored: number;
  clearedPositions: Array<{ x: number; y: number; type: DirtType }>;
}

function hash2d(ix: number, iy: number, seed: number): number {
  let n = ix * 374761393 + iy * 668265263 + seed * 1442695041;
  n = (n ^ (n >> 13)) * 1274126177;
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

function smoothNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2d(ix, iy, seed);
  const b = hash2d(ix + 1, iy, seed);
  const c = hash2d(ix, iy + 1, seed);
  const d = hash2d(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number, seed: number): number {
  let v = 0;
  let amp = 0.52;
  let freq = 1;
  for (let i = 0; i < 4; i++) {
    v += amp * smoothNoise(x * freq, y * freq, seed + i * 31);
    freq *= 2.05;
    amp *= 0.48;
  }
  return v;
}

export class DirtGrid {
  readonly cols = GRID_COLS;
  readonly rows = GRID_ROWS;
  readonly cellSize = GRID_CELL_SIZE;

  readonly types: Uint8Array;
  readonly hp: Float32Array;
  readonly maxHp: Float32Array;
  readonly grain: Uint8Array;

  totalDirtCells = 0;
  cleanedDirtCells = 0;

  // Dirty bounding box in cell coordinates for fast partial canvas redraw
  dirtyMinX = 0;
  dirtyMinY = 0;
  dirtyMaxX = GRID_COLS - 1;
  dirtyMaxY = GRID_ROWS - 1;
  hasDirtyRegion = true;

  constructor() {
    const count = this.cols * this.rows;
    this.types = new Uint8Array(count);
    this.hp = new Float32Array(count);
    this.maxHp = new Float32Array(count);
    this.grain = new Uint8Array(count);
  }

  generateForSector(sector: SectorDef, seed = Math.floor(Math.random() * 10000)): void {
    this.totalDirtCells = 0;
    this.cleanedDirtCells = 0;

    // Precompute drive gear center so we leave a tiny enticing brass peek at start
    const primary = sector.gears[0];

    for (let cy = 0; cy < this.rows; cy++) {
      const wy = cy * this.cellSize + this.cellSize * 0.5;
      for (let cx = 0; cx < this.cols; cx++) {
        const wx = cx * this.cellSize + this.cellSize * 0.5;
        const idx = cy * this.cols + cx;

        const n1 = fbm(cx * 0.045, cy * 0.045, seed);
        const n2 = fbm(cx * 0.085, cy * 0.085, seed + 777);
        const gVal = Math.floor(hash2d(cx, cy, seed + 13) * 255);
        this.grain[idx] = gVal;

        // Distance from primary gear center: leave a tiny polished glint in the very center
        const dPrimary = Math.hypot(wx - primary.x, wy - primary.y);
        if (dPrimary < 26) {
          this.types[idx] = DirtType.Clean;
          this.hp[idx] = 0;
          this.maxHp[idx] = 0;
          continue;
        }

        // Check proximity to any gear or bolt so crust hugs mechanism richly
        let nearGear = false;
        for (let i = 0; i < sector.gears.length; i++) {
          const gr = sector.gears[i];
          const d = Math.hypot(wx - gr.x, wy - gr.y);
          if (d < gr.radius + 36) {
            nearGear = true;
            break;
          }
        }

        // Edge vignette leaves subtle darker dust at far border
        const edgeX = Math.min(wx, WORLD_WIDTH - wx) / 90;
        const edgeY = Math.min(wy, WORLD_HEIGHT - wy) / 70;
        const edgeFade = Math.min(1, Math.min(edgeX, edgeY));

        let type = DirtType.Dust;
        let hpVal = 0.24 * sector.crustToughness;

        const tarThreshold = 1.0 - sector.tarDensity * (nearGear ? 1.12 : 0.6);
        const rustThreshold = 1.0 - sector.rustDensity * (nearGear ? 1.08 : 0.78);
        const armorThreshold = 1.0 - sector.armorDensity * (nearGear ? 1.15 : 0.4);

        if (n1 > armorThreshold && n2 > 0.56 && dPrimary > 125) {
          type = DirtType.Armored;
          hpVal = (3.4 + n1 * 1.4) * sector.crustToughness;
        } else if (n2 > tarThreshold && edgeFade > 0.35 && dPrimary > 65) {
          type = DirtType.Tar;
          hpVal = (2.35 + n2 * 1.2) * sector.crustToughness;
        } else if (n1 > rustThreshold || (nearGear && n1 > rustThreshold - 0.14)) {
          type = DirtType.Rust;
          hpVal = (1.35 + n1 * 1.45) * sector.crustToughness;
        } else {
          type = DirtType.Dust;
          hpVal = (0.2 + n1 * 0.16) * sector.crustToughness;
        }

        this.types[idx] = type;
        this.hp[idx] = hpVal;
        this.maxHp[idx] = hpVal;
        this.totalDirtCells++;
      }
    }

    this.markAllDirty();
  }

  markAllDirty(): void {
    this.dirtyMinX = 0;
    this.dirtyMinY = 0;
    this.dirtyMaxX = this.cols - 1;
    this.dirtyMaxY = this.rows - 1;
    this.hasDirtyRegion = true;
  }

  private markDirty(cx: number, cy: number): void {
    const pad = 1; // include 1-cell border so rust lip bevel updates cleanly
    const x0 = Math.max(0, cx - pad);
    const y0 = Math.max(0, cy - pad);
    const x1 = Math.min(this.cols - 1, cx + pad);
    const y1 = Math.min(this.rows - 1, cy + pad);

    if (!this.hasDirtyRegion) {
      this.dirtyMinX = x0;
      this.dirtyMinY = y0;
      this.dirtyMaxX = x1;
      this.dirtyMaxY = y1;
      this.hasDirtyRegion = true;
    } else {
      if (x0 < this.dirtyMinX) this.dirtyMinX = x0;
      if (y0 < this.dirtyMinY) this.dirtyMinY = y0;
      if (x1 > this.dirtyMaxX) this.dirtyMaxX = x1;
      if (y1 > this.dirtyMaxY) this.dirtyMaxY = y1;
    }
  }

  clearDirtyFlag(): void {
    this.hasDirtyRegion = false;
  }

  getCleanPercent(): number {
    if (this.totalDirtCells <= 0) return 100;
    return Math.min(100, (this.cleanedDirtCells / this.totalDirtCells) * 100);
  }

  /**
   * Grind a circular brush area at (wx, wy) with different powers per dirt type.
   */
  grindCircle(
    wx: number,
    wy: number,
    radius: number,
    dt: number,
    dustPower: number,
    rustPower: number,
    tarPower: number,
    armorPower = 0.35,
    recordPositions = true,
  ): GrindResult {
    const res: GrindResult = {
      cellsCleared: 0,
      damageDealt: 0,
      dominantType: DirtType.Clean,
      hitRust: 0,
      hitTar: 0,
      hitDust: 0,
      hitArmored: 0,
      clearedPositions: [],
    };

    const rSq = radius * radius;
    const minCx = Math.max(0, Math.floor((wx - radius) / this.cellSize));
    const maxCx = Math.min(this.cols - 1, Math.floor((wx + radius) / this.cellSize));
    const minCy = Math.max(0, Math.floor((wy - radius) / this.cellSize));
    const maxCy = Math.min(this.rows - 1, Math.floor((wy + radius) / this.cellSize));

    for (let cy = minCy; cy <= maxCy; cy++) {
      const cellY = cy * this.cellSize + this.cellSize * 0.5;
      const dy = cellY - wy;
      const dySq = dy * dy;
      const rowOffset = cy * this.cols;

      for (let cx = minCx; cx <= maxCx; cx++) {
        const idx = rowOffset + cx;
        const t = this.types[idx] as DirtType;
        if (t === DirtType.Clean) continue;

        const cellX = cx * this.cellSize + this.cellSize * 0.5;
        const dx = cellX - wx;
        const dSq = dx * dx + dySq;
        if (dSq > rSq) continue;

        const distNorm = Math.sqrt(dSq) / radius;
        const falloff = 1 - distNorm * distNorm * 0.65;

        let power = dustPower;
        if (t === DirtType.Armored) {
          power = armorPower;
          res.hitArmored++;
        } else if (t === DirtType.Rust) {
          power = rustPower;
          res.hitRust++;
        } else if (t === DirtType.Tar) {
          power = tarPower;
          res.hitTar++;
        } else {
          res.hitDust++;
        }

        const dmg = power * falloff * dt;
        const prevHp = this.hp[idx];
        const nextHp = prevHp - dmg;
        res.damageDealt += Math.min(prevHp, dmg);

        if (nextHp <= 0) {
          this.types[idx] = DirtType.Clean;
          this.hp[idx] = 0;
          this.cleanedDirtCells++;
          res.cellsCleared++;
          if (recordPositions && res.clearedPositions.length < 28) {
            res.clearedPositions.push({ x: cellX, y: cellY, type: t });
          }
        } else {
          this.hp[idx] = nextHp;
        }
        this.markDirty(cx, cy);
      }
    }

    if (res.hitArmored >= res.hitTar && res.hitArmored >= res.hitRust && res.hitArmored > 0) {
      res.dominantType = DirtType.Armored;
    } else if (res.hitTar >= res.hitRust && res.hitTar >= res.hitDust && res.hitTar > 0) {
      res.dominantType = DirtType.Tar;
    } else if (res.hitRust >= res.hitDust && res.hitRust > 0) {
      res.dominantType = DirtType.Rust;
    } else if (res.hitDust > 0) {
      res.dominantType = DirtType.Dust;
    }

    return res;
  }

  /**
   * Splatters fresh viscous tar/rust back onto the board (used on Critical Valve failure).
   */
  splatterTar(wx: number, wy: number, radius: number, toughness = 1.4): void {
    const rSq = radius * radius;
    const minCx = Math.max(0, Math.floor((wx - radius) / this.cellSize));
    const maxCx = Math.min(this.cols - 1, Math.floor((wx + radius) / this.cellSize));
    const minCy = Math.max(0, Math.floor((wy - radius) / this.cellSize));
    const maxCy = Math.min(this.rows - 1, Math.floor((wy + radius) / this.cellSize));

    for (let cy = minCy; cy <= maxCy; cy++) {
      const cellY = cy * this.cellSize + this.cellSize * 0.5;
      const dy = cellY - wy;
      const dySq = dy * dy;
      const rowOffset = cy * this.cols;
      for (let cx = minCx; cx <= maxCx; cx++) {
        const idx = rowOffset + cx;
        const cellX = cx * this.cellSize + this.cellSize * 0.5;
        const dx = cellX - wx;
        const dSq = dx * dx + dySq;
        if (dSq > rSq) continue;
        const distNorm = Math.sqrt(dSq) / radius;
        const jitter = 0.72 + (this.grain[idx] / 255) * 0.35;
        if (distNorm > jitter) continue;

        if (this.types[idx] === DirtType.Clean) {
          this.cleanedDirtCells = Math.max(0, this.cleanedDirtCells - 1);
        }
        this.types[idx] = distNorm < 0.62 ? DirtType.Tar : DirtType.Rust;
        const hpVal = (distNorm < 0.62 ? 2.4 : 1.5) * toughness;
        this.hp[idx] = hpVal;
        this.maxHp[idx] = hpVal;
        this.markDirty(cx, cy);
      }
    }
  }

  /**
   * Instant explosive blast (used for seized bolt steam explosions & resonance waves).
   */
  blastCircle(wx: number, wy: number, radius: number, strength = 99): number {
    let cleared = 0;
    const rSq = radius * radius;
    const minCx = Math.max(0, Math.floor((wx - radius) / this.cellSize));
    const maxCx = Math.min(this.cols - 1, Math.floor((wx + radius) / this.cellSize));
    const minCy = Math.max(0, Math.floor((wy - radius) / this.cellSize));
    const maxCy = Math.min(this.rows - 1, Math.floor((wy + radius) / this.cellSize));

    for (let cy = minCy; cy <= maxCy; cy++) {
      const cellY = cy * this.cellSize + this.cellSize * 0.5;
      const dy = cellY - wy;
      const dySq = dy * dy;
      const rowOffset = cy * this.cols;

      for (let cx = minCx; cx <= maxCx; cx++) {
        const idx = rowOffset + cx;
        if (this.types[idx] === DirtType.Clean) continue;
        const cellX = cx * this.cellSize + this.cellSize * 0.5;
        const dx = cellX - wx;
        const dSq = dx * dx + dySq;
        if (dSq > rSq) continue;

        const distNorm = Math.sqrt(dSq) / radius;
        // Organic ragged blast edge
        const edgeJitter = 0.84 + (this.grain[idx] / 255) * 0.24;
        if (distNorm > edgeJitter) continue;

        const dmg = strength * (1 - distNorm * 0.55);
        this.hp[idx] -= dmg;
        if (this.hp[idx] <= 0) {
          this.types[idx] = DirtType.Clean;
          this.hp[idx] = 0;
          this.cleanedDirtCells++;
          cleared++;
        }
        this.markDirty(cx, cy);
      }
    }

    return cleared;
  }

  /**
   * Compute clean ratio [0..1] inside a gear disk.
   */
  measureDiskCleanRatio(wx: number, wy: number, radius: number): number {
    const rSq = radius * radius;
    const minCx = Math.max(0, Math.floor((wx - radius) / this.cellSize));
    const maxCx = Math.min(this.cols - 1, Math.floor((wx + radius) / this.cellSize));
    const minCy = Math.max(0, Math.floor((wy - radius) / this.cellSize));
    const maxCy = Math.min(this.rows - 1, Math.floor((wy + radius) / this.cellSize));

    let total = 0;
    let clean = 0;

    // Stride 2 for super fast gear checks with high accuracy
    for (let cy = minCy; cy <= maxCy; cy += 2) {
      const cellY = cy * this.cellSize + this.cellSize * 0.5;
      const dy = cellY - wy;
      const dySq = dy * dy;
      const rowOffset = cy * this.cols;
      for (let cx = minCx; cx <= maxCx; cx += 2) {
        const cellX = cx * this.cellSize + this.cellSize * 0.5;
        const dx = cellX - wx;
        if (dx * dx + dySq > rSq) continue;
        total++;
        if (this.types[rowOffset + cx] === DirtType.Clean) {
          clean++;
        }
      }
    }

    return total > 0 ? clean / total : 1;
  }

  /**
   * Find a nearby dirty cell for polish bots to target.
   */
  findNearestDirtyPoint(fromX: number, fromY: number): { x: number; y: number } | null {
    let bestDistSq = Infinity;
    let bestX = 0;
    let bestY = 0;
    let found = false;

    // Sample grid sparsely for instant O(1) feel
    const stride = 5;
    for (let cy = 4; cy < this.rows - 4; cy += stride) {
      const wy = cy * this.cellSize + this.cellSize * 0.5;
      const rowOffset = cy * this.cols;
      for (let cx = 4; cx < this.cols - 4; cx += stride) {
        const t = this.types[rowOffset + cx];
        if (t === DirtType.Clean) continue;
        const wx = cx * this.cellSize + this.cellSize * 0.5;
        const dx = wx - fromX;
        const dy = wy - fromY;
        const dSq = dx * dx + dy * dy;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestX = wx;
          bestY = wy;
          found = true;
        }
      }
    }

    return found ? { x: bestX, y: bestY } : null;
  }

  getTypeAtWorld(wx: number, wy: number): DirtType {
    const cx = Math.floor(wx / this.cellSize);
    const cy = Math.floor(wy / this.cellSize);
    if (cx < 0 || cx >= this.cols || cy < 0 || cy >= this.rows) return DirtType.Clean;
    return this.types[cy * this.cols + cx] as DirtType;
  }
}
