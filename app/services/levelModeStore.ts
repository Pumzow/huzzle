import { appConfig } from "../config/appConfig";
import { mainMenuSceneConfig } from "../config/scenes/mainMenuSceneConfig";
import type { LevelMode } from "../types/levelModeTypes";
import { offlineLevelStore } from "./offlineLevelStore";
import { storageController } from "@pumzow/game-engine";

type CasualProgress = {
  readonly currentLevel: number;
};

type ModeConfig = {
  readonly default: LevelMode;
  readonly challengeUnlock: {
    readonly enabled: boolean;
    readonly requiredCasualLevels: number;
  };
};

function isLevelMode(value: unknown): value is LevelMode {
  return value === "casual" || value === "challenge";
}

export class LevelModeStore {
  private mode: LevelMode;
  private howToPlaySeen = false;
  private challengeUnlockNoticeSeen = false;

  constructor(
    private readonly casualProgress: CasualProgress = offlineLevelStore,
    private readonly config: ModeConfig = mainMenuSceneConfig.modes,
  ) {
    this.mode = this.readMode();
    this.howToPlaySeen = this.readFlag(
      appConfig.levels.howToPlaySeenStorageKey,
    );
    this.challengeUnlockNoticeSeen = this.readFlag(
      appConfig.levels.challengeUnlockNoticeSeenStorageKey,
    );
    if (this.mode === "challenge" && !this.challengeUnlocked) {
      this.mode = "casual";
    }
  }

  initialize(): void {
    this.applyMode();
  }

  get current(): LevelMode {
    if (this.mode === "challenge" && !this.challengeUnlocked) {
      this.mode = "casual";
      this.persistMode();
    }
    return this.mode;
  }

  get requiredCasualLevels(): number {
    return this.config.challengeUnlock.enabled
      ? Math.max(0, Math.trunc(this.config.challengeUnlock.requiredCasualLevels))
      : 0;
  }

  get completedCasualLevels(): number {
    return Math.max(0, Math.trunc(this.casualProgress.currentLevel));
  }

  get challengeUnlocked(): boolean {
    return !this.config.challengeUnlock.enabled ||
      this.completedCasualLevels >= this.requiredCasualLevels;
  }

  get challengeUnlockProgress(): number {
    return Math.min(this.completedCasualLevels, this.requiredCasualLevels);
  }

  select(mode: LevelMode): boolean {
    if (mode === "challenge" && !this.challengeUnlocked) return false;
    this.mode = mode;
    this.persistMode();
    this.applyMode();
    return true;
  }

  get hasSeenHowToPlay(): boolean {
    return this.howToPlaySeen;
  }

  markHowToPlaySeen(): void {
    this.howToPlaySeen = true;
    this.writeFlag(appConfig.levels.howToPlaySeenStorageKey);
  }

  get hasSeenChallengeUnlockNotice(): boolean {
    return this.challengeUnlockNoticeSeen;
  }

  get shouldShowChallengeUnlockNotice(): boolean {
    return this.config.challengeUnlock.enabled &&
      this.challengeUnlocked &&
      !this.hasSeenChallengeUnlockNotice;
  }

  markChallengeUnlockNoticeSeen(): void {
    this.challengeUnlockNoticeSeen = true;
    this.writeFlag(appConfig.levels.challengeUnlockNoticeSeenStorageKey);
  }

  private readMode(): LevelMode {
    const stored = storageController.getString(appConfig.levels.modeStorageKey);
    return isLevelMode(stored) ? stored : this.config.default;
  }

  private persistMode(): void {
    storageController.setString(appConfig.levels.modeStorageKey, this.mode);
  }

  private readFlag(key: string): boolean {
    return storageController.getBoolean(key) ?? false;
  }

  private writeFlag(key: string): void {
    storageController.setBoolean(key, true);
  }

  private applyMode(): void {
    if (typeof document === "undefined") return;
    document.documentElement.dataset.gameMode = this.mode;
  }
}

export const levelModeStore = new LevelModeStore();
