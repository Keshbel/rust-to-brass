export const WORLD_WIDTH = 1280;
export const WORLD_HEIGHT = 760;

export const enum DirtType {
  Clean = 0,
  Dust = 1,
  Rust = 2,
  Tar = 3,
  Armored = 4, // Hardened oxidized scale — resists weak brush, shatters from Overdrive / Bolt Blast / Upgrades
}

export type UpgradeBranch = 'core' | 'tool' | 'synergy' | 'bot' | 'steam';

export interface UpgradeNodeDef {
  id: string;
  name: string;
  icon: string;
  branch: UpgradeBranch;
  x: number;
  y: number;
  requires: string[];
  maxLevel: number;
  baseCost: number;
  costMult: number;
  desc: (level: number) => string;
}

export interface ComputedStats {
  toolRadius: number;
  rustPower: number;
  tarPower: number;
  dustPower: number;
  armorPen: number; // 0..1+ multiplier vs Armored Scale
  trailWidth: number;
  boltHeatRate: number;
  ventBlastRadius: number;
  ricochetCount: number;
  ricochetDamage: number;
  chainSteamRadius: number;
  boltBlastRadius: number;
  laserRingInterval: number;
  laserRingRadius: number;
  laserRingPower: number;
  botCount: number;
  botSpeed: number;
  botRadius: number;
  botPower: number;
  botHuntBolts: boolean;
  runDuration: number;
  brassMultiplier: number;
  gearUnlockThreshold: number;
  gearPassiveMult: number;
  comboPerGear: number;
  magnetRadius: number;
  turbineResonance: number;
  sector2Unlocked: boolean;
  sector3Unlocked: boolean;
}

export type MetalTone = 'brass' | 'copper' | 'gold' | 'steel';

export interface GearDef {
  id: string;
  x: number;
  y: number;
  radius: number;
  teeth: number;
  tone: MetalTone;
  spokes: number;
  isDrive?: boolean;
  isTurbine?: boolean;
  neighbors: string[];
  reward: number;
  lockedByBolt?: string; // Gear cannot spin until this bolt is blown!
}

export interface GearState extends GearDef {
  angle: number;
  angularVel: number;
  targetDir: number;
  cleanRatio: number;
  unlocked: boolean;
  powered: boolean;
  unlockFlash: number;
  passiveTimer: number;
  jammedByBolt: boolean;
}

export interface ConduitDef {
  fromGear: string;
  toGear: string;
  points: Array<[number, number]>;
}

export interface PistonDef {
  x: number;
  y: number;
  angle: number;
  length: number;
  width: number;
  linkedGear: string;
  stroke: number;
}

export interface GaugeDef {
  x: number;
  y: number;
  radius: number;
  linkedGear: string;
}

export interface BoltDef {
  id: string;
  x: number;
  y: number;
  radius: number;
  maxHeat: number;
  reward: number;
}

export interface BoltState extends BoltDef {
  heat: number;
  exploded: boolean;
  shake: number;
  flash: number;
  criticalTimer: number; // > 0 when this bolt is an urgent Pressure Surge target!
  criticalMax: number;
}

export interface SectorDef {
  id: number;
  code: string;
  name: string;
  subtitle: string;
  rustDensity: number;
  tarDensity: number;
  armorDensity: number;
  crustToughness: number;
  rewardMult: number;
  gears: GearDef[];
  conduits: ConduitDef[];
  pistons: PistonDef[];
  gauges: GaugeDef[];
  bolts: BoltDef[];
}

export interface PolishBot {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spinAngle: number;
  targetX: number;
  targetY: number;
  retargetTimer: number;
  sparkTimer: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  kind: 'spark' | 'flake' | 'dust' | 'steam' | 'tar' | 'ring' | 'arc';
  color: string;
  gravity: number;
  ricochet?: boolean;
  ricochetPower?: number;
  tx?: number;
  ty?: number;
}

export interface ShavingPickup {
  x: number;
  y: number;
  vx: number;
  vy: number;
  value: number;
  life: number;
  magnetized: boolean;
  size: number;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export interface SaveData {
  version: number;
  brass: number;
  totalBrassEarned: number;
  runsCompleted: number;
  selectedSector: number;
  upgrades: Record<string, number>;
  bestCleanBySector: Record<number, number>;
  muted: boolean;
}

export type GamePhase = 'intro' | 'playing' | 'summary' | 'tree';

export interface RunSummary {
  brassEarned: number;
  gearsUnlocked: number;
  totalGears: number;
  cleanPercent: number;
  maxCombo: number;
  sectorCleared: boolean;
  doubleClaimed: boolean;
  extraSteamClaimed: boolean;
}
