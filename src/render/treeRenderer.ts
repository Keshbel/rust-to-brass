import {
  getUpgradeCost,
  isNodeUnlocked,
  UPGRADE_MAP,
  UPGRADE_TREE,
} from '../data/tree';
import type { SaveData, UpgradeBranch, UpgradeNodeDef } from '../data/types';

const BRANCH_COLORS: Record<UpgradeBranch, string> = {
  core: '#ffe08a',
  tool: '#f2b84b',
  synergy: '#38e8d8',
  bot: '#9be564',
  steam: '#e87a46',
};

interface TreeBurst {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
}

export class TreeView {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private dpr = 1;
  private width = 1;
  private height = 1;

  // Camera in tree-world coordinates
  camX = 0;
  camY = 82;
  zoom = 0.84;

  selectedId: string | null = 'core_brush';
  hoveredId: string | null = null;

  private isDragging = false;
  private dragMoved = false;
  private lastX = 0;
  private lastY = 0;
  private pinchDist = 0;
  private bursts: TreeBurst[] = [];

  private getSave: () => SaveData;
  private onSelect: (node: UpgradeNodeDef | null) => void;
  private onQuickBuy: (nodeId: string) => boolean;

  constructor(
    canvas: HTMLCanvasElement,
    getSave: () => SaveData,
    onSelect: (node: UpgradeNodeDef | null) => void,
    onQuickBuy: (nodeId: string) => boolean,
  ) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.getSave = getSave;
    this.onSelect = onSelect;
    this.onQuickBuy = onQuickBuy;

    this.bindEvents();
    this.resize();
  }

  resize(): void {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    if (this.width < 760 && this.zoom > 0.72) {
      this.zoom = 0.62;
    }
  }

  resetCamera(): void {
    this.camX = 0;
    this.camY = 82;
    this.zoom = this.width < 760 ? 0.58 : 0.84;
  }

  adjustZoom(factor: number): void {
    this.zoom = Math.max(0.4, Math.min(1.8, this.zoom * factor));
  }

  spawnPurchaseBurst(nodeId: string): void {
    const node = UPGRADE_MAP[nodeId];
    if (!node) return;
    const col = BRANCH_COLORS[node.branch];
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2 + Math.random() * 0.2;
      const spd = 70 + Math.random() * 140;
      this.bursts.push({
        x: node.x,
        y: node.y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.55 + Math.random() * 0.25,
        color: i % 2 === 0 ? '#ffe79c' : col,
      });
    }
  }

  private screenToWorld(sx: number, sy: number): { x: number; y: number } {
    return {
      x: (sx - this.width * 0.5) / this.zoom + this.camX,
      y: (sy - this.height * 0.5) / this.zoom + this.camY,
    };
  }

  private hitTest(sx: number, sy: number): UpgradeNodeDef | null {
    const pt = this.screenToWorld(sx, sy);
    for (const node of UPGRADE_TREE) {
      const r = node.id === 'core_brush' ? 38 : 32;
      if (Math.hypot(pt.x - node.x, pt.y - node.y) <= r + 6) {
        return node;
      }
    }
    return null;
  }

  private bindEvents(): void {
    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') return; // handled by touch events for pinch
      this.isDragging = true;
      this.dragMoved = false;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    });

    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      if (this.isDragging) {
        const dx = e.clientX - this.lastX;
        const dy = e.clientY - this.lastY;
        if (Math.hypot(dx, dy) > 4) this.dragMoved = true;
        this.camX -= dx / this.zoom;
        this.camY -= dy / this.zoom;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
      } else {
        const hit = this.hitTest(e.clientX, e.clientY);
        this.hoveredId = hit?.id ?? null;
      }
    });

    window.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'touch') return;
      if (!this.isDragging) return;
      this.isDragging = false;
      if (!this.dragMoved) {
        const hit = this.hitTest(e.clientX, e.clientY);
        if (hit) {
          if (this.selectedId === hit.id) {
            // Second click buys immediately!
            this.onQuickBuy(hit.id);
          } else {
            this.selectedId = hit.id;
            this.onSelect(hit);
          }
        }
      }
    });

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.12 : 0.89;
        const before = this.screenToWorld(e.clientX, e.clientY);
        this.zoom = Math.max(0.4, Math.min(1.8, this.zoom * factor));
        const after = this.screenToWorld(e.clientX, e.clientY);
        this.camX += before.x - after.x;
        this.camY += before.y - after.y;
      },
      { passive: false },
    );

    // Touch pan + pinch zoom
    this.canvas.addEventListener(
      'touchstart',
      (e) => {
        e.preventDefault();
        if (e.touches.length === 1) {
          this.isDragging = true;
          this.dragMoved = false;
          this.lastX = e.touches[0].clientX;
          this.lastY = e.touches[0].clientY;
        } else if (e.touches.length === 2) {
          this.isDragging = false;
          this.pinchDist = Math.hypot(
            e.touches[0].clientX - e.touches[1].clientX,
            e.touches[0].clientY - e.touches[1].clientY,
          );
        }
      },
      { passive: false },
    );

    this.canvas.addEventListener(
      'touchmove',
      (e) => {
        e.preventDefault();
        if (e.touches.length === 1 && this.isDragging) {
          const dx = e.touches[0].clientX - this.lastX;
          const dy = e.touches[0].clientY - this.lastY;
          if (Math.hypot(dx, dy) > 5) this.dragMoved = true;
          this.camX -= dx / this.zoom;
          this.camY -= dy / this.zoom;
          this.lastX = e.touches[0].clientX;
          this.lastY = e.touches[0].clientY;
        } else if (e.touches.length === 2) {
          const d = Math.hypot(
            e.touches[0].clientX - e.touches[1].clientX,
            e.touches[0].clientY - e.touches[1].clientY,
          );
          if (this.pinchDist > 0) {
            this.zoom = Math.max(0.4, Math.min(1.8, this.zoom * (d / this.pinchDist)));
          }
          this.pinchDist = d;
        }
      },
      { passive: false },
    );

    this.canvas.addEventListener('touchend', (e) => {
      if (e.touches.length === 0 && this.isDragging && !this.dragMoved) {
        const hit = this.hitTest(this.lastX, this.lastY);
        if (hit) {
          this.selectedId = hit.id;
          this.onSelect(hit);
        }
      }
      if (e.touches.length === 0) {
        this.isDragging = false;
        this.pinchDist = 0;
      }
    });
  }

  render(dt: number, time: number): void {
    const ctx = this.ctx;
    const save = this.getSave();
    const levels = save.upgrades;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Blueprint workshop background
    const bg = ctx.createRadialGradient(
      this.width * 0.5,
      this.height * 0.5,
      60,
      this.width * 0.5,
      this.height * 0.5,
      Math.max(this.width, this.height) * 0.75,
    );
    bg.addColorStop(0, '#181514');
    bg.addColorStop(1, '#090808');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, this.width, this.height);

    // Transform into tree world space
    ctx.translate(this.width * 0.5, this.height * 0.5);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.camX, -this.camY);

    // Blueprint grid
    this.drawGrid(ctx);

    // Draw connecting brass/energy edges first
    for (const node of UPGRADE_TREE) {
      const unlocked = isNodeUnlocked(node, levels);
      const lvl = levels[node.id] ?? 0;
      const col = BRANCH_COLORS[node.branch];

      for (const reqId of node.requires) {
        const parent = UPGRADE_MAP[reqId];
        if (!parent) continue;
        const parentOwned = (levels[reqId] ?? 0) > 0;

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(parent.x, parent.y);
        ctx.lineTo(node.x, node.y);
        ctx.lineCap = 'round';

        if (lvl > 0) {
          ctx.strokeStyle = col;
          ctx.shadowColor = col;
          ctx.shadowBlur = 10;
          ctx.lineWidth = 5;
          ctx.stroke();

          ctx.setLineDash([8, 14]);
          ctx.lineDashOffset = -time * 42;
          ctx.strokeStyle = '#fff5d1';
          ctx.lineWidth = 2;
          ctx.stroke();
        } else if (parentOwned && unlocked) {
          ctx.strokeStyle = 'rgba(230, 182, 85, 0.42)';
          ctx.lineWidth = 3.5;
          ctx.stroke();
        } else {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // Draw nodes
    for (const node of UPGRADE_TREE) {
      this.drawNode(ctx, node, save, time);
    }

    // Update & render purchase spark bursts
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.life -= dt;
      if (b.life <= 0) {
        this.bursts.splice(i, 1);
        continue;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.vx *= 0.94;
      b.vy *= 0.94;
      ctx.save();
      ctx.globalAlpha = Math.min(1, b.life * 2);
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.arc(b.x, b.y, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  private drawGrid(ctx: CanvasRenderingContext2D): void {
    const step = 60;
    const minX = Math.floor((this.camX - this.width / this.zoom) / step) * step;
    const maxX = Math.ceil((this.camX + this.width / this.zoom) / step) * step;
    const minY = Math.floor((this.camY - this.height / this.zoom) / step) * step;
    const maxY = Math.ceil((this.camY + this.height / this.zoom) / step) * step;

    ctx.strokeStyle = 'rgba(230, 182, 85, 0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = minX; x <= maxX; x += step) {
      ctx.moveTo(x, minY);
      ctx.lineTo(x, maxY);
    }
    for (let y = minY; y <= maxY; y += step) {
      ctx.moveTo(minX, y);
      ctx.lineTo(maxX, y);
    }
    ctx.stroke();
  }

  private drawNode(
    ctx: CanvasRenderingContext2D,
    node: UpgradeNodeDef,
    save: SaveData,
    time: number,
  ): void {
    const lvl = save.upgrades[node.id] ?? 0;
    const unlocked = isNodeUnlocked(node, save.upgrades);
    const maxed = lvl >= node.maxLevel;
    const cost = getUpgradeCost(node, lvl);
    const canAfford = unlocked && !maxed && save.brass >= cost;
    const isSelected = this.selectedId === node.id;
    const isHovered = this.hoveredId === node.id;
    const col = BRANCH_COLORS[node.branch];
    const r = node.id === 'core_brush' ? 37 : 31;

    ctx.save();
    ctx.translate(node.x, node.y);

    // Pulsing halo if affordable
    if (canAfford) {
      const pulse = 0.55 + Math.sin(time * 5.2 + node.x * 0.02) * 0.45;
      ctx.beginPath();
      ctx.arc(0, 0, r + 8 + pulse * 5, 0, Math.PI * 2);
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.25 + pulse * 0.4;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Selected ring
    if (isSelected || isHovered) {
      ctx.beginPath();
      ctx.arc(0, 0, r + 6, 0, Math.PI * 2);
      ctx.strokeStyle = isSelected ? '#fff2be' : 'rgba(255, 242, 190, 0.45)';
      ctx.lineWidth = isSelected ? 2.5 : 1.5;
      ctx.stroke();
    }

    // Main circular node plate
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    if (!unlocked) {
      ctx.fillStyle = '#141212';
    } else if (maxed) {
      const g = ctx.createRadialGradient(-8, -8, 4, 0, 0, r);
      g.addColorStop(0, '#5a4317');
      g.addColorStop(1, '#261a0a');
      ctx.fillStyle = g;
    } else if (lvl > 0) {
      ctx.fillStyle = '#241c17';
    } else {
      ctx.fillStyle = '#1a1512';
    }
    ctx.fill();

    ctx.lineWidth = maxed ? 3.5 : unlocked ? 2.5 : 1.8;
    ctx.strokeStyle = !unlocked
      ? 'rgba(255, 255, 255, 0.14)'
      : maxed
        ? '#ffe58f'
        : canAfford
          ? col
          : 'rgba(230, 182, 85, 0.45)';
    ctx.stroke();

    // Level arc around node
    if (lvl > 0 && !maxed) {
      ctx.beginPath();
      ctx.arc(0, 0, r - 4, -Math.PI / 2, -Math.PI / 2 + (lvl / node.maxLevel) * Math.PI * 2);
      ctx.strokeStyle = col;
      ctx.lineWidth = 3.2;
      ctx.stroke();
    }

    // Icon
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `${node.id === 'core_brush' ? 24 : 20}px "Segoe UI Emoji", "Segoe UI", sans-serif`;
    ctx.globalAlpha = unlocked ? 1 : 0.32;
    ctx.fillStyle = '#fff5dc';
    ctx.fillText(unlocked ? node.icon : '🔒', 0, -2);
    ctx.globalAlpha = 1;

    // Level pill under icon
    ctx.font = '800 10px "Segoe UI", sans-serif';
    ctx.fillStyle = maxed ? '#ffe48a' : unlocked ? col : '#6e655c';
    ctx.fillText(maxed ? 'MAX' : `${lvl}/${node.maxLevel}`, 0, r - 11);

    // Node name label below circle
    ctx.font = '700 11px "Segoe UI", sans-serif';
    ctx.fillStyle = unlocked ? '#f4ead7' : 'rgba(244, 234, 215, 0.35)';
    ctx.fillText(node.name, 0, r + 15);

    // Cost tag if unlocked & not maxed
    if (unlocked && !maxed) {
      ctx.font = '800 10px "Segoe UI", sans-serif';
      ctx.fillStyle = canAfford ? '#ffe08a' : '#8a7a6a';
      ctx.fillText(`⚙ ${cost}`, 0, r + 29);
    }

    ctx.restore();
  }
}
