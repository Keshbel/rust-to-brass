import { SoundEngine } from './audio/soundEngine';
import { SECTORS } from './data/sectors';
import {
  computeStats,
  getUpgradeCost,
  isNodeUnlocked,
  UPGRADE_MAP,
} from './data/tree';
import type { RunSummary, UpgradeNodeDef } from './data/types';
import { platformSDK } from './platform/sdk';
import { TreeView } from './render/treeRenderer';
import { GameEngine, type HudSnapshot } from './sim/gameEngine';

// DOM references
const gameCanvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const overlayCanvas = document.getElementById('overlay-canvas') as HTMLCanvasElement;
const treeCanvas = document.getElementById('tree-canvas') as HTMLCanvasElement;

const hudEl = document.getElementById('hud')!;
const hudBrass = document.getElementById('hud-brass')!;
const hudSectorName = document.getElementById('hud-sector-name')!;
const hudTime = document.getElementById('hud-time')!;
const hudSteamFill = document.getElementById('hud-steam-fill')!;
const hudGears = document.getElementById('hud-gears')!;
const hudClean = document.getElementById('hud-clean')!;
const hudCombo = document.getElementById('hud-combo')!;
const btnEndRun = document.getElementById('btn-end-run')!;
const btnMute = document.getElementById('btn-mute')!;

const introOverlay = document.getElementById('intro-overlay')!;
const btnStartRun = document.getElementById('btn-start-run')!;
const btnIntroTree = document.getElementById('btn-intro-tree')!;

const summaryModal = document.getElementById('summary-modal')!;
const summaryBadge = document.getElementById('summary-badge')!;
const summaryTitle = document.getElementById('summary-title')!;
const sumBrass = document.getElementById('sum-brass')!;
const sumGears = document.getElementById('sum-gears')!;
const sumClean = document.getElementById('sum-clean')!;
const sumCombo = document.getElementById('sum-combo')!;
const btnAdSteam = document.getElementById('btn-ad-steam') as HTMLButtonElement;
const btnAdDouble = document.getElementById('btn-ad-double') as HTMLButtonElement;
const btnGoTree = document.getElementById('btn-go-tree')!;
const btnQuickRetry = document.getElementById('btn-quick-retry')!;

const treeScreen = document.getElementById('tree-screen')!;
const treeBrass = document.getElementById('tree-brass')!;
const sectorSwitcher = document.getElementById('sector-switcher')!;
const btnTreePlay = document.getElementById('btn-tree-play')!;
const btnZoomIn = document.getElementById('btn-zoom-in')!;
const btnZoomOut = document.getElementById('btn-zoom-out')!;
const btnZoomReset = document.getElementById('btn-zoom-reset')!;
const btnResetSave = document.getElementById('btn-reset-save')!;

const nodeInspector = document.getElementById('node-inspector')!;
const inspIcon = document.getElementById('insp-icon')!;
const inspName = document.getElementById('insp-name')!;
const inspLvl = document.getElementById('insp-lvl')!;
const inspDesc = document.getElementById('insp-desc')!;
const inspCost = document.getElementById('insp-cost')!;
const btnBuyNode = document.getElementById('btn-buy-node') as HTMLButtonElement;

const adModal = document.getElementById('ad-modal')!;
const adTitle = document.getElementById('ad-title')!;
const adProgressFill = document.getElementById('ad-progress-fill')!;

// Initialize state & engines
let save = platformSDK.loadSave();
const sound = new SoundEngine();
sound.setMuted(save.muted);
btnMute.textContent = save.muted ? '🔇' : '🔊';

if (save.runsCompleted > 0 || save.brass > 0) {
  btnIntroTree.classList.remove('hidden');
}

function formatNum(n: number): string {
  if (n >= 100000) return `${(n / 1000).toFixed(1)}k`;
  return Math.floor(n).toLocaleString('ru-RU');
}

function updateHud(snap: HudSnapshot): void {
  hudBrass.textContent = formatNum(snap.brass);
  treeBrass.textContent = formatNum(snap.brass);
  hudSectorName.textContent = snap.sectorLabel;
  hudTime.textContent = `${snap.timeLeft.toFixed(1)}с`;
  const pct = Math.max(0, Math.min(100, (snap.timeLeft / Math.max(1, snap.maxTime)) * 100));
  hudSteamFill.style.width = `${pct}%`;

  const isLow = snap.timeLeft <= 7.5 && snap.phase === 'playing';
  hudTime.classList.toggle('low', isLow);
  hudSteamFill.classList.toggle('low', isLow);

  hudGears.textContent = `ШЕСТЕРНИ: ${snap.gearsUnlocked} / ${snap.totalGears}`;
  hudClean.textContent = `ОЧИСТКА: ${snap.cleanPercent}%`;
  hudCombo.textContent = `×${snap.combo.toFixed(1)}`;
}

let currentSummary: RunSummary | null = null;

function showSummary(summary: RunSummary): void {
  currentSummary = summary;
  summaryBadge.textContent = summary.sectorCleared
    ? 'МЕХАНИЗМ ПОЛНОСТЬЮ ВОССТАНОВЛЕН!'
    : 'ДАВЛЕНИЕ ПАРА ИСЧЕРПАНО';
  summaryTitle.textContent = summary.sectorCleared ? 'СЕКТОР ОЖИВЛЁН' : 'ЗАБЕГ ЗАВЕРШЁН';
  sumBrass.textContent = `+${formatNum(summary.brassEarned)}`;
  sumGears.textContent = `${summary.gearsUnlocked} / ${summary.totalGears}`;
  sumClean.textContent = `${summary.cleanPercent}%`;
  sumCombo.textContent = `×${summary.maxCombo.toFixed(1)}`;

  btnAdSteam.disabled = summary.extraSteamClaimed || summary.sectorCleared;
  btnAdDouble.disabled = summary.doubleClaimed || summary.brassEarned <= 0;

  summaryModal.classList.remove('hidden');
}

const engine = new GameEngine(gameCanvas, overlayCanvas, sound, save, {
  onHudUpdate: updateHud,
  onRunEnd: showSummary,
  onSaveNeeded: () => platformSDK.saveProgress(save),
  onIntroAutoStart: () => {
    if (engine.phase === 'intro') {
      introOverlay.classList.add('hidden');
      hudEl.classList.remove('hidden');
      engine.startRun(true);
    }
  },
});

// Upgrade Tree View
let selectedNode: UpgradeNodeDef | null = UPGRADE_MAP['core_brush'];

function renderInspector(node: UpgradeNodeDef | null): void {
  selectedNode = node;
  if (!node) {
    nodeInspector.classList.add('hidden');
    return;
  }

  const lvl = save.upgrades[node.id] ?? 0;
  const unlocked = isNodeUnlocked(node, save.upgrades);
  const maxed = lvl >= node.maxLevel;
  const cost = getUpgradeCost(node, lvl);
  const canAfford = unlocked && !maxed && save.brass >= cost;

  inspIcon.textContent = node.icon;
  inspName.textContent = node.name;
  inspLvl.textContent = maxed ? `Ур. ${lvl} / ${node.maxLevel} · MAX` : `Ур. ${lvl} / ${node.maxLevel}`;
  inspDesc.textContent = node.desc(lvl);

  if (!unlocked) {
    inspCost.textContent = 'ТРЕБУЕТСЯ ПРЕДЫДУЩИЙ УЗЕЛ';
    btnBuyNode.textContent = 'ЗАКРЫТО';
    btnBuyNode.disabled = true;
  } else if (maxed) {
    inspCost.textContent = 'МАКСИМАЛЬНЫЙ УРОВЕНЬ';
    btnBuyNode.textContent = 'ГОТОВО';
    btnBuyNode.disabled = true;
  } else {
    inspCost.textContent = `⚙ ${formatNum(cost)}`;
    btnBuyNode.textContent = 'УЛУЧШИТЬ';
    btnBuyNode.disabled = !canAfford;
  }

  nodeInspector.classList.remove('hidden');
}

function tryBuyNode(nodeId: string): boolean {
  const node = UPGRADE_MAP[nodeId];
  if (!node) return false;
  const lvl = save.upgrades[node.id] ?? 0;
  if (lvl >= node.maxLevel) return false;
  if (!isNodeUnlocked(node, save.upgrades)) {
    sound.playUpgradeClick(false);
    return false;
  }
  const cost = getUpgradeCost(node, lvl);
  if (save.brass < cost) {
    sound.playUpgradeClick(false);
    return false;
  }

  save.brass -= cost;
  save.upgrades[node.id] = lvl + 1;

  // Auto-select newly unlocked sector
  if (node.id === 'sector_02') save.selectedSector = 2;
  if (node.id === 'sector_03') save.selectedSector = 3;

  platformSDK.saveProgress(save);
  sound.playUpgradeClick(true);
  treeView.spawnPurchaseBurst(node.id);
  treeBrass.textContent = formatNum(save.brass);
  renderSectorSwitcher();
  renderInspector(node);
  return true;
}

const treeView = new TreeView(
  treeCanvas,
  () => save,
  (node) => {
    sound.unlock();
    sound.playUpgradeClick(true);
    renderInspector(node);
  },
  (nodeId) => tryBuyNode(nodeId),
);

function renderSectorSwitcher(): void {
  const stats = computeStats(save.upgrades);
  sectorSwitcher.innerHTML = '';

  for (const sec of SECTORS) {
    const unlocked =
      sec.id === 1 ||
      (sec.id === 2 && stats.sector2Unlocked) ||
      (sec.id === 3 && stats.sector3Unlocked);

    const btn = document.createElement('button');
    btn.className = 'sector-btn';
    if (save.selectedSector === sec.id) btn.classList.add('active');
    if (!unlocked) btn.classList.add('locked');

    const best = save.bestCleanBySector[sec.id] ?? 0;
    btn.textContent = unlocked
      ? `0${sec.id} · ${sec.name}${best > 0 ? ` (${best}%)` : ''}`
      : `🔒 0${sec.id}`;

    btn.addEventListener('click', () => {
      if (!unlocked) {
        sound.playUpgradeClick(false);
        return;
      }
      sound.playUpgradeClick(true);
      save.selectedSector = sec.id;
      platformSDK.saveProgress(save);
      renderSectorSwitcher();
    });

    sectorSwitcher.appendChild(btn);
  }
}

function openTreeScreen(): void {
  sound.unlock();
  introOverlay.classList.add('hidden');
  summaryModal.classList.add('hidden');
  hudEl.classList.add('hidden');
  treeScreen.classList.remove('hidden');
  engine.setPhase('tree');
  treeView.resize();
  treeBrass.textContent = formatNum(save.brass);
  renderSectorSwitcher();
  renderInspector(selectedNode ?? UPGRADE_MAP['core_brush']);
}

function launchFreshRun(): void {
  sound.unlock();
  introOverlay.classList.add('hidden');
  summaryModal.classList.add('hidden');
  treeScreen.classList.add('hidden');
  hudEl.classList.remove('hidden');
  engine.startRun(false);
}

// Button Listeners
btnStartRun.addEventListener('click', () => {
  sound.unlock();
  introOverlay.classList.add('hidden');
  hudEl.classList.remove('hidden');
  engine.startRun(true);
});

btnIntroTree.addEventListener('click', openTreeScreen);
btnGoTree.addEventListener('click', openTreeScreen);
btnEndRun.addEventListener('click', () => engine.finishRunEarly());
btnQuickRetry.addEventListener('click', launchFreshRun);
btnTreePlay.addEventListener('click', launchFreshRun);

btnBuyNode.addEventListener('click', () => {
  if (selectedNode) tryBuyNode(selectedNode.id);
});

btnMute.addEventListener('click', () => {
  sound.unlock();
  const next = !sound.isMuted();
  sound.setMuted(next);
  save.muted = next;
  btnMute.textContent = next ? '🔇' : '🔊';
  platformSDK.saveProgress(save);
});

btnZoomIn.addEventListener('click', () => treeView.adjustZoom(1.2));
btnZoomOut.addEventListener('click', () => treeView.adjustZoom(0.83));
btnZoomReset.addEventListener('click', () => treeView.resetCamera());
btnResetSave.addEventListener('click', () => {
  if (!window.confirm('Сбросить весь прогресс и дерево прокачки?')) return;
  save = platformSDK.resetSave();
  engine.save = save;
  engine.prepareSector(1);
  treeBrass.textContent = '0';
  renderSectorSwitcher();
  renderInspector(UPGRADE_MAP['core_brush']);
});

// Rewarded Video Ad Stubs
async function runAdFlow(title: string, placement: 'extra_steam' | 'double_brass'): Promise<boolean> {
  adTitle.textContent = title;
  adProgressFill.style.width = '0%';
  adModal.classList.remove('hidden');
  const ok = await platformSDK.showRewardedAd(placement, (pct) => {
    adProgressFill.style.width = `${Math.round(pct * 100)}%`;
  });
  adModal.classList.add('hidden');
  return ok;
}

btnAdSteam.addEventListener('click', async () => {
  if (btnAdSteam.disabled) return;
  const ok = await runAdFlow('Подкачка пара (+20 сек)...', 'extra_steam');
  if (ok) {
    summaryModal.classList.add('hidden');
    hudEl.classList.remove('hidden');
    engine.grantExtraSteam(20);
  }
});

btnAdDouble.addEventListener('click', async () => {
  if (btnAdDouble.disabled || !currentSummary) return;
  const ok = await runAdFlow('Удвоение латунной стружки...', 'double_brass');
  if (ok) {
    engine.claimDoubleRunBrass();
    sumBrass.textContent = `+${formatNum(currentSummary.brassEarned)}`;
    btnAdDouble.disabled = true;
    sound.playUpgradeClick(true);
  }
});

// Window Resize
window.addEventListener('resize', () => {
  engine.resize();
  treeView.resize();
});

// Main 60 FPS Animation Loop
let lastTime = performance.now();
function loop(now: number): void {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (engine.phase === 'tree') {
    treeView.render(dt, now * 0.001);
  } else {
    engine.update(dt);
    engine.render();
  }

  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
