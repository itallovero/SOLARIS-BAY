import { SaveData } from '../types';

const STORAGE_KEY = 'solaris_bay_save_v1';

export function createDefaultSave(): SaveData {
  return {
    version: 1,
    cash: 1200,
    rep: 0,
    completedMissions: [],
    collectedRelics: [],
    completedStunts: [],
    unlockedVehicles: ['sports', 'compact'],
    upgrades: {
      engineLevel: 0,
      handlingLevel: 0,
      armorLevel: 0,
      nitrousUnlocked: false,
    },
    garagePaintColor: 0xd94218,
    stats: {
      distanceDriven: 0,
      stuntsLanded: 0,
      missionsDone: 0,
      sideJobsDone: 0,
    },
    settings: {
      quality: 'high',
      bloom: true,
      masterVolume: 0.72,
      sfxVolume: 0.8,
      radioVolume: 0.55,
      mouseSensitivity: 1.0,
      invertY: false,
    },
  };
}

export class SaveSystem {
  public data: SaveData;

  constructor() {
    this.data = this.load();
  }

  public hasExistingSave(): boolean {
    try {
      return localStorage.getItem(STORAGE_KEY) !== null;
    } catch {
      return false;
    }
  }

  public load(): SaveData {
    const def = createDefaultSave();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return def;
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      return {
        ...def,
        ...parsed,
        upgrades: { ...def.upgrades, ...(parsed.upgrades ?? {}) },
        stats: { ...def.stats, ...(parsed.stats ?? {}) },
        settings: { ...def.settings, ...(parsed.settings ?? {}) },
      };
    } catch {
      return def;
    }
  }

  public save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch (e) {
      console.warn('Could not persist save data to localStorage', e);
    }
  }

  public resetNewGame(): void {
    const prevSettings = { ...this.data.settings };
    this.data = createDefaultSave();
    this.data.settings = prevSettings;
    this.save();
  }
}
