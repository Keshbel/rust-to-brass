import type { SaveData } from '../data/types';

export type RewardPlacement = 'extra_steam' | 'double_brass';

export interface PlatformSDK {
  readonly name: string;
  loadSave(): SaveData;
  saveProgress(data: SaveData): void;
  resetSave(): SaveData;
  showRewardedAd(
    placement: RewardPlacement,
    onProgress?: (pct: number) => void,
  ): Promise<boolean>;
}

const SAVE_KEY = 'rust_to_brass_save_v1';

export function createDefaultSave(): SaveData {
  return {
    version: 1,
    brass: 0,
    totalBrassEarned: 0,
    runsCompleted: 0,
    selectedSector: 1,
    upgrades: {},
    bestCleanBySector: {},
    muted: false,
  };
}

class WebDemoSDK implements PlatformSDK {
  readonly name = 'web-demo';

  loadSave(): SaveData {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return createDefaultSave();
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      return {
        ...createDefaultSave(),
        ...parsed,
        upgrades: parsed.upgrades ?? {},
        bestCleanBySector: parsed.bestCleanBySector ?? {},
      };
    } catch {
      return createDefaultSave();
    }
  }

  saveProgress(data: SaveData): void {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    } catch {
      // ignore storage quota/privacy errors
    }
  }

  resetSave(): SaveData {
    const fresh = createDefaultSave();
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch {
      // ignore
    }
    return fresh;
  }

  async showRewardedAd(
    _placement: RewardPlacement,
    onProgress?: (pct: number) => void,
  ): Promise<boolean> {
    // Prototype stub: simulates a 1.3s rewarded video ad.
    // Replace with wx.createRewardedVideoAd (WeChat), Steam overlay, or CrazyGames SDK.
    const durationMs = 1300;
    const start = performance.now();
    return new Promise((resolve) => {
      const step = (now: number) => {
        const pct = Math.min(1, (now - start) / durationMs);
        onProgress?.(pct);
        if (pct >= 1) {
          resolve(true);
        } else {
          requestAnimationFrame(step);
        }
      };
      requestAnimationFrame(step);
    });
  }
}

export const platformSDK: PlatformSDK = new WebDemoSDK();
