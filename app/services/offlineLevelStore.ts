import { appConfig } from "../config/appConfig";
import { storageController } from "@pumzow/game-engine";

function validIndex(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export class OfflineLevelStore {
  private memoryIndex = 0;
  private debugForced = false;

  get currentLevel(): number {
    const raw = storageController.getValue(appConfig.levels.offlineProgressStorageKey);
    if (raw !== null && raw !== undefined) {
      const stored = Number(raw);
      if (validIndex(stored)) this.memoryIndex = stored;
    }
    return this.memoryIndex;
  }

  complete(levelIndex: number): number {
    const next = Math.max(this.currentLevel, Math.max(0, Math.trunc(levelIndex)) + 1);
    this.memoryIndex = next;
    storageController.setValue(appConfig.levels.offlineProgressStorageKey, String(next));
    return next;
  }

  get isDebugForced(): boolean {
    return this.debugForced;
  }

  setDebugForced(enabled: boolean): void {
    this.debugForced = enabled;
  }
}

export const offlineLevelStore = new OfflineLevelStore();
