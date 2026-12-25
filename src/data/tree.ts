import type { ComputedStats, UpgradeNodeDef } from './types';

export const UPGRADE_TREE: UpgradeNodeDef[] = [
  // ==================== CORE ====================
  {
    id: 'core_brush',
    name: 'Латунная щётка',
    icon: '⚙',
    branch: 'core',
    x: 0,
    y: 0,
    requires: [],
    maxLevel: 3,
    baseCost: 25,
    costMult: 2.1,
    desc: (lvl) =>
      `Базовая калибровка инструмента. +15% мощности шлифовки и +8% латуни за уровень (сейчас +${lvl * 15}% / +${lvl * 8}%).`,
  },

  // ==================== TOOL BRANCH (LEFT / TOP-LEFT) ====================
  {
    id: 'tool_radius',
    name: 'Широкая насадка',
    icon: '◎',
    branch: 'tool',
    x: -175,
    y: -55,
    requires: ['core_brush'],
    maxLevel: 4,
    baseCost: 40,
    costMult: 1.9,
    desc: (lvl) =>
      `Увеличивает радиус инструмента на +8 px за уровень (сейчас +${lvl * 8} px).`,
  },
  {
    id: 'tool_power',
    name: 'Алмазное зерно',
    icon: '✦',
    branch: 'tool',
    x: -195,
    y: 70,
    requires: ['core_brush'],
    maxLevel: 4,
    baseCost: 50,
    costMult: 1.95,
    desc: (lvl) =>
      `Пробивает толстую ржавчину (+40%/ур.) и бронекорку (+30% пробития/ур., сейчас ур. ${lvl}).`,
  },
  {
    id: 'tool_heat',
    name: 'Паровой факел',
    icon: '🔥',
    branch: 'tool',
    x: -355,
    y: -120,
    requires: ['tool_radius'],
    maxLevel: 3,
    baseCost: 95,
    costMult: 2.1,
    desc: (lvl) =>
      `Растапливает застывший мазут (+55%/ур.) и ускоряет прогрев закисших болтов (+40%/ур.). Сейчас ур. ${lvl}.`,
  },
  {
    id: 'tool_sweep',
    name: 'Инерционный след',
    icon: '〰',
    branch: 'tool',
    x: -370,
    y: 10,
    requires: ['tool_radius', 'tool_power'],
    maxLevel: 3,
    baseCost: 115,
    costMult: 2.15,
    desc: (lvl) =>
      `Быстрое движение оставляет более широкий шлифующий шлейф (+22% к охвату дуги за уровень, сейчас +${lvl * 22}%).`,
  },
  {
    id: 'tool_overpressure',
    name: 'Сверхдавление',
    icon: '⚡',
    branch: 'tool',
    x: -520,
    y: -55,
    requires: ['tool_heat', 'tool_sweep'],
    maxLevel: 3,
    baseCost: 260,
    costMult: 2.35,
    desc: (lvl) =>
      `Пиковая подача пара: +30% урона по всем типам корки и +4 сек к давлению за уровень (ур. ${lvl}).`,
  },

  // ==================== SYNERGY BRANCH (TOP / TOP-RIGHT) ====================
  {
    id: 'syn_ricochet',
    name: 'Искры-рикошеты',
    icon: '✴',
    branch: 'synergy',
    x: 170,
    y: -95,
    requires: ['core_brush'],
    maxLevel: 3,
    baseCost: 65,
    costMult: 2.1,
    desc: (lvl) =>
      `Золотые искры от шлифовки сами сбивают соседнюю ржавчину (${lvl === 0 ? 'открывает рикошеты' : `${lvl * 2} активных рикошета`}).`,
  },
  {
    id: 'syn_chain_steam',
    name: 'Цепной паровой удар',
    icon: '💥',
    branch: 'synergy',
    x: 345,
    y: -155,
    requires: ['syn_ricochet'],
    maxLevel: 3,
    baseCost: 120,
    costMult: 2.2,
    desc: (lvl) =>
      `Взрыв закисшего болта срывает корку в большем радиусе (+28 px/ур., сейчас +${lvl * 28} px) и детонирует соседние болты по цепи.`,
  },
  {
    id: 'syn_laser_ring',
    name: 'Лазерное кольцо',
    icon: '⭕',
    branch: 'synergy',
    x: 355,
    y: -25,
    requires: ['syn_ricochet'],
    maxLevel: 3,
    baseCost: 150,
    costMult: 2.25,
    desc: (lvl) =>
      `Каждые ${(3.4 - Math.min(lvl, 3) * 0.65).toFixed(1)} сек вокруг курсора расходится бирюзовый импульс, срезающий ржавчину и мазут.`,
  },
  {
    id: 'syn_combo',
    name: 'Динамо-комбо',
    icon: '◈',
    branch: 'synergy',
    x: 15,
    y: -185,
    requires: ['core_brush'],
    maxLevel: 3,
    baseCost: 75,
    costMult: 2.0,
    desc: (lvl) =>
      `Каждая запущенная шестерня сильнее разгоняет комбо-множитель стружки (+${Math.round((0.18 + lvl * 0.08) * 100)}% за шестерню).`,
  },
  {
    id: 'syn_magnet',
    name: 'Магнитная катушка',
    icon: '🧲',
    branch: 'synergy',
    x: 185,
    y: -235,
    requires: ['syn_combo'],
    maxLevel: 3,
    baseCost: 90,
    costMult: 2.0,
    desc: (lvl) =>
      `Увеличивает радиус и скорость магнитного притяжения латунной стружки (+90 px/ур., сейчас +${lvl * 90} px).`,
  },
  {
    id: 'syn_resonance',
    name: 'Резонанс турбины',
    icon: '☀',
    branch: 'synergy',
    x: 525,
    y: -90,
    requires: ['syn_chain_steam', 'syn_laser_ring'],
    maxLevel: 2,
    baseCost: 420,
    costMult: 2.6,
    desc: (lvl) =>
      `Освобождение шестерни выпускает очищающую ударную волну и даёт +45% латуни за уровень (сейчас +${lvl * 45}%).`,
  },

  // ==================== AUTOMATION / BOTS BRANCH (BOTTOM-RIGHT) ====================
  {
    id: 'bot_unlock',
    name: 'Робот-полировщик',
    icon: '🤖',
    branch: 'bot',
    x: 175,
    y: 85,
    requires: ['core_brush'],
    maxLevel: 1,
    baseCost: 85,
    costMult: 1,
    desc: () =>
      `Выпускает латунного мини-бота, который катается по очищенному металлу и сам грызёт границу ржавчины.`,
  },
  {
    id: 'bot_swarm',
    name: 'Рой полировщиков',
    icon: '🐝',
    branch: 'bot',
    x: 345,
    y: 120,
    requires: ['bot_unlock'],
    maxLevel: 5,
    baseCost: 130,
    costMult: 1.95,
    desc: (lvl) =>
      `Добавляет +2 мини-бота за уровень (до 11 роботов в секторе! Сейчас +${lvl * 2}).`,
  },
  {
    id: 'bot_speed',
    name: 'Привод ботов',
    icon: '»',
    branch: 'bot',
    x: 205,
    y: 225,
    requires: ['bot_unlock'],
    maxLevel: 3,
    baseCost: 110,
    costMult: 2.0,
    desc: (lvl) =>
      `Ускоряет движение и перенацеливание роботов-полировщиков на +28% за уровень (сейчас +${lvl * 28}%).`,
  },
  {
    id: 'bot_grinder',
    name: 'Турбо-фреза ботов',
    icon: '✹',
    branch: 'bot',
    x: 375,
    y: 255,
    requires: ['bot_speed', 'bot_swarm'],
    maxLevel: 3,
    baseCost: 190,
    costMult: 2.15,
    desc: (lvl) =>
      `Увеличивает радиус и мощность шлифовки каждого робота на +35% за уровень (сейчас +${lvl * 35}%).`,
  },
  {
    id: 'bot_hunter',
    name: 'Искатель клапанов',
    icon: '🎯',
    branch: 'bot',
    x: 525,
    y: 185,
    requires: ['bot_swarm', 'bot_grinder'],
    maxLevel: 2,
    baseCost: 340,
    costMult: 2.4,
    desc: (lvl) =>
      `Боты охотятся за закисшими болтами и помогают доводить их до парового взрыва (ур. ${lvl}).`,
  },

  // ==================== STEAM / ECONOMY / SECTORS (BOTTOM / BOTTOM-LEFT) ====================
  {
    id: 'steam_tank',
    name: 'Бак давления',
    icon: '⏱',
    branch: 'steam',
    x: -15,
    y: 165,
    requires: ['core_brush'],
    maxLevel: 4,
    baseCost: 45,
    costMult: 1.85,
    desc: (lvl) =>
      `Увеличивает длительность забега на +5 сек за уровень (сейчас +${lvl * 5} сек).`,
  },
  {
    id: 'steam_yield',
    name: 'Чистая латунь',
    icon: '🪙',
    branch: 'steam',
    x: -175,
    y: 215,
    requires: ['steam_tank'],
    maxLevel: 4,
    baseCost: 60,
    costMult: 1.9,
    desc: (lvl) =>
      `+25% латунной стружки со всех источников за уровень (сейчас +${lvl * 25}%).`,
  },
  {
    id: 'steam_torque',
    name: 'Смазка осей',
    icon: '💧',
    branch: 'steam',
    x: 10,
    y: 305,
    requires: ['steam_tank'],
    maxLevel: 3,
    baseCost: 105,
    costMult: 2.1,
    desc: (lvl) =>
      `Шестерни срываются с места легче (-3% порога/ур.) и дают +40% пассивной стружки при вращении (сейчас +${lvl * 40}%).`,
  },
  {
    id: 'sector_02',
    name: 'Сектор 02: Коллектор',
    icon: '🗝',
    branch: 'steam',
    x: -195,
    y: 355,
    requires: ['steam_yield', 'steam_torque'],
    maxLevel: 1,
    baseCost: 320,
    costMult: 1,
    desc: () =>
      `Открывает Сектор 02 «Паровой коллектор»: 13 шестерён, двойной привод, ×1.9 к наградам.`,
  },
  {
    id: 'sector_03',
    name: 'Сектор 03: Турбина',
    icon: '👑',
    branch: 'steam',
    x: -375,
    y: 355,
    requires: ['sector_02'],
    maxLevel: 1,
    baseCost: 950,
    costMult: 1,
    desc: () =>
      `Открывает Сектор 03 «Великая турбина»: гигантский ротор, 14 сателлитов, ×3.2 к наградам.`,
  },
];

export const UPGRADE_MAP: Record<string, UpgradeNodeDef> = Object.fromEntries(
  UPGRADE_TREE.map((n) => [n.id, n]),
);

export function getUpgradeCost(node: UpgradeNodeDef, currentLevel: number): number {
  return Math.round(node.baseCost * Math.pow(node.costMult, currentLevel));
}

export function isNodeUnlocked(
  node: UpgradeNodeDef,
  levels: Record<string, number>,
): boolean {
  if (node.requires.length === 0) return true;
  return node.requires.some((reqId) => (levels[reqId] ?? 0) > 0);
}

export function computeStats(levels: Record<string, number>): ComputedStats {
  const g = (id: string) => levels[id] ?? 0;

  const core = g('core_brush');
  const radius = g('tool_radius');
  const power = g('tool_power');
  const heat = g('tool_heat');
  const sweep = g('tool_sweep');
  const over = g('tool_overpressure');

  const ricochet = g('syn_ricochet');
  const chain = g('syn_chain_steam');
  const laser = g('syn_laser_ring');
  const combo = g('syn_combo');
  const magnet = g('syn_magnet');
  const resonance = g('syn_resonance');

  const botUnlock = g('bot_unlock');
  const botSwarm = g('bot_swarm');
  const botSpeed = g('bot_speed');
  const botGrinder = g('bot_grinder');
  const botHunter = g('bot_hunter');

  const tank = g('steam_tank');
  const yieldLvl = g('steam_yield');
  const torque = g('steam_torque');

  const basePowerMult = (1 + core * 0.15) * (1 + over * 0.3);

  return {
    toolRadius: 30 + radius * 8,
    dustPower: 5.2 * basePowerMult,
    rustPower: 1.45 * (1 + power * 0.4) * basePowerMult,
    tarPower: 0.58 * (1 + heat * 0.65) * basePowerMult,
    armorPen: 0.22 + power * 0.3 + over * 0.25,
    trailWidth: 1 + sweep * 0.22,
    boltHeatRate: 0.92 * (1 + heat * 0.42) * (1 + over * 0.18),
    ventBlastRadius: 88 + radius * 14 + over * 18,
    ricochetCount: ricochet > 0 ? ricochet * 2 : 0,
    ricochetDamage: 0.85 + ricochet * 0.45,
    chainSteamRadius: chain > 0 ? 235 + chain * 55 : 0,
    boltBlastRadius: 122 + chain * 28,
    laserRingInterval: laser > 0 ? Math.max(1.2, 3.4 - laser * 0.65) : 0,
    laserRingRadius: laser > 0 ? 118 + laser * 28 : 0,
    laserRingPower: laser > 0 ? 1.85 + laser * 0.7 : 0,
    botCount: botUnlock > 0 ? 1 + botSwarm * 2 : 0,
    botSpeed: 122 * (1 + botSpeed * 0.28),
    botRadius: 20 * (1 + botGrinder * 0.16),
    botPower: 1.05 * (1 + botGrinder * 0.35),
    botHuntBolts: botHunter > 0,
    runDuration: 28 + tank * 5 + over * 4,
    brassMultiplier:
      (1 + core * 0.08) * (1 + yieldLvl * 0.25) * (1 + resonance * 0.45),
    gearUnlockThreshold: Math.max(0.7, 0.8 - torque * 0.03),
    gearPassiveMult: 1 + torque * 0.4,
    comboPerGear: 0.22 + combo * 0.09,
    magnetRadius: 150 + magnet * 90,
    turbineResonance: resonance,
    sector2Unlocked: g('sector_02') > 0,
    sector3Unlocked: g('sector_03') > 0,
  };
}
