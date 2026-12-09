import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { huzzle } from "drygon-huzzle-rules";

import { appConfig } from "../../app/config/appConfig";
import { LevelProgressStore } from "../../app/services/levelProgressStore";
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

describe("LevelProgressStore", () => {
  test("migrates legacy guest progress and awards points once", async () => {
    const expectedPoints = huzzle.utils.pointsForCompletion(2, 6, "card");
    localStorageMock.setItem(appConfig.platform.progressStorageKey, "2");
    const store = new LevelProgressStore(
      {
        getHuzzleProgress: async () => ({ currentLevel: 0, points: 0 }),
        saveHuzzleProgress: async () => ({ currentLevel: 0, points: 0 }),
        completeHuzzleLevel: async () => ({ currentLevel: 0, points: 0, pointsAwarded: 0 }),
      },
      { authenticationToken: null },
    );

    expect(await store.load()).toEqual({ currentLevel: 2, points: 0, totalPoints: 0, isCheater: false });
    expect(await store.complete(3, 2, 6, "card")).toEqual({ currentLevel: 3, points: expectedPoints, totalPoints: expectedPoints, isCheater: false, pointsAwarded: expectedPoints });
    expect(await store.complete(3, 3, 6, "card")).toEqual({ currentLevel: 3, points: expectedPoints, totalPoints: expectedPoints, isCheater: false, pointsAwarded: 0 });
    expect(await store.load()).toEqual({ currentLevel: 3, points: expectedPoints, totalPoints: expectedPoints, isCheater: false });
  });

  test("uses server progress for authenticated players", async () => {
    const completed: Array<{ level: number; stars: number; gridSize: number; tileShape: string }> = [];
    const store = new LevelProgressStore(
      {
        getHuzzleProgress: async () => ({ currentLevel: 4, points: 700 }),
        saveHuzzleProgress: async (_token, level, points) => ({ currentLevel: level, points }),
        completeHuzzleLevel: async (_token, level, stars, gridSize, tileShape) => {
          completed.push({ level, stars, gridSize, tileShape });
          return { currentLevel: level, points: 1000, pointsAwarded: 300 };
        },
      },
      { authenticationToken: "jwt" },
    );

    expect(await store.load()).toEqual({ currentLevel: 4, points: 700, totalPoints: 700, isCheater: false });
    expect(await store.complete(5, 3, 8, "verticalHexagon")).toEqual({ currentLevel: 5, points: 1000, totalPoints: 1000, isCheater: false, pointsAwarded: 300 });
    expect(completed).toEqual([{ level: 5, stars: 3, gridSize: 8, tileShape: "verticalHexagon" }]);
  });

  test("merges higher guest progress into the authenticated profile", async () => {
    const saved: Array<{ level: number; points: number; totalPoints: number }> = [];
    localStorageMock.setItem(appConfig.platform.progressStorageKey, JSON.stringify({
      currentLevel: 6,
      points: 900,
    }));
    const store = new LevelProgressStore(
      {
        getHuzzleProgress: async () => ({ currentLevel: 2, points: 500 }),
        saveHuzzleProgress: async (_token, level, points, totalPoints) => {
          saved.push({ level, points, totalPoints });
          return { currentLevel: level, points, totalPoints };
        },
        completeHuzzleLevel: async () => ({ currentLevel: 0, points: 0, pointsAwarded: 0 }),
      },
      { authenticationToken: "jwt" },
    );

    expect(await store.syncAuthenticated()).toEqual({ currentLevel: 6, points: 900, totalPoints: 900, isCheater: false });
    expect(saved).toEqual([{ level: 6, points: 900, totalPoints: 900 }]);
  });

  test("keeps local progress available when server loading fails", async () => {
    localStorageMock.setItem(appConfig.platform.progressStorageKey, "5");
    const store = new LevelProgressStore(
      {
        getHuzzleProgress: async () => { throw new Error("offline"); },
        saveHuzzleProgress: async (_token, level, points) => ({ currentLevel: level, points }),
        completeHuzzleLevel: async () => { throw new Error("offline"); },
      },
      { authenticationToken: "jwt" },
    );

    expect(await store.load()).toEqual({ currentLevel: 5, points: 0, totalPoints: 0, isCheater: false });
    await expect(store.syncAuthenticated()).rejects.toThrow("offline");
  });

  test("resets local points on Monday while keeping level progress", async () => {
    localStorageMock.setItem(appConfig.platform.progressStorageKey, JSON.stringify({
      currentLevel: 8,
      points: 1400,
      weekStart: "2026-08-24",
    }));
    const store = new LevelProgressStore(
      {
        getHuzzleProgress: async () => ({ currentLevel: 0, points: 0 }),
        saveHuzzleProgress: async () => ({ currentLevel: 0, points: 0 }),
        completeHuzzleLevel: async () => ({ currentLevel: 0, points: 0, pointsAwarded: 0 }),
      },
      { authenticationToken: null },
      () => new Date("2026-08-31T00:00:00.000Z"),
    );

    expect(await store.load()).toEqual({ currentLevel: 8, points: 0, totalPoints: 1400, isCheater: false });
  });

  test("keeps a server cheater flag in the active progress", async () => {
    const store = new LevelProgressStore(
      {
        getHuzzleProgress: async () => ({
          currentLevel: 3,
          points: 700,
          totalPoints: 50_000,
          isCheater: true,
        }),
        saveHuzzleProgress: async () => ({ currentLevel: 3, points: 700, totalPoints: 50_000, isCheater: true }),
        completeHuzzleLevel: async () => ({ currentLevel: 4, points: 700, totalPoints: 50_000, isCheater: true, pointsAwarded: 0 }),
      },
      { authenticationToken: "jwt" },
    );

    expect(await store.load()).toEqual({ currentLevel: 3, points: 700, totalPoints: 50_000, isCheater: true });
    expect(store.isCheater).toBe(true);
  });

  test("waits for session restoration before choosing storage", async () => {
    localStorageMock.setItem(appConfig.platform.progressStorageKey, "1");
    let restored = false;
    const session = {
      get authenticationToken() { return restored ? "jwt" : null; },
      whenReady: async () => { restored = true; },
    };
    const store = new LevelProgressStore(
      {
        getHuzzleProgress: async () => ({ currentLevel: 7, points: 1200 }),
        saveHuzzleProgress: async (_token, level, points) => ({ currentLevel: level, points }),
        completeHuzzleLevel: async () => ({ currentLevel: 0, points: 0, pointsAwarded: 0 }),
      },
      session,
    );

    expect(await store.load()).toEqual({ currentLevel: 7, points: 1200, totalPoints: 1200, isCheater: false });
  });

  test("keeps debug progress in memory and away from authenticated APIs", async () => {
    let progressLoads = 0;
    let completions = 0;
    const store = new LevelProgressStore(
      {
        getHuzzleProgress: async () => {
          progressLoads += 1;
          return { currentLevel: 2, points: 100 };
        },
        saveHuzzleProgress: async (_token, level, points) => ({
          currentLevel: level,
          points,
        }),
        completeHuzzleLevel: async () => {
          completions += 1;
          return { currentLevel: 0, points: 0, pointsAwarded: 0 };
        },
      },
      { authenticationToken: "jwt" },
    );

    expect(store.setDebugProgress(8, 900, true)).toEqual({
      currentLevel: 8,
      points: 900,
      totalPoints: 900,
      isCheater: true,
    });
    expect(await store.load()).toEqual(store.current);
    expect(await store.complete(9, 3, 4, "square")).toEqual({
      currentLevel: 9,
      points: 900,
      totalPoints: 900,
      isCheater: true,
      pointsAwarded: 0,
    });
    expect(progressLoads).toBe(0);
    expect(completions).toBe(0);
    expect(localStorageMock.getItem(appConfig.platform.progressStorageKey)).toBeNull();

    store.clearDebugProgress();
    await store.load();
    expect(progressLoads).toBe(1);
  });
});
