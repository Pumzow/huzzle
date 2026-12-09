import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { appConfig } from "../../app/config/appConfig";
import { OfflineLevelStore } from "../../app/services/offlineLevelStore";
const storageValues = new Map<string, string>();
const localStorageMock = {
  getItem: (key: string) => storageValues.get(key) ?? null,
  setItem: (key: string, value: string) => { storageValues.set(key, value); },
  removeItem: (key: string) => { storageValues.delete(key); },
};
const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
Object.defineProperty(globalThis, "window", {
  configurable: true,
  value: { localStorage: localStorageMock, sessionStorage: localStorageMock },
});
beforeEach(() => storageValues.clear());
afterAll(() => {
  if (previousWindow)
    Object.defineProperty(globalThis, "window", previousWindow);
  else Reflect.deleteProperty(globalThis, "window");
});

describe("OfflineLevelStore", () => {
  test("starts at the first offline level and persists completion", () => {
    const store = new OfflineLevelStore();
    expect(store.currentLevel).toBe(0);
    expect(store.complete(0)).toBe(1);
    expect(new OfflineLevelStore().currentLevel).toBe(1);
  });

  test("never moves progression backwards", () => {
    localStorageMock.setItem(appConfig.levels.offlineProgressStorageKey, "8");
    const store = new OfflineLevelStore();
    expect(store.complete(3)).toBe(8);
    expect(store.complete(8)).toBe(9);
  });

  test("keeps the debug override in memory", () => {
    const store = new OfflineLevelStore();
    store.setDebugForced(true);
    expect(store.isDebugForced).toBe(true);
    expect(localStorageMock.getItem(appConfig.levels.offlineProgressStorageKey)).toBeNull();
  });
});
