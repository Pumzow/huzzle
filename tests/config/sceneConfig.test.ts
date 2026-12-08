import { describe, expect, test } from "bun:test";

import { customPuzzleSceneConfig } from "../../app/config/scenes/customPuzzleSceneConfig";
import { gameIntroSceneConfig } from "../../app/config/scenes/gameIntroSceneConfig";
import { puzzleSceneConfig } from "../../app/config/scenes/puzzleSceneConfig";
import { mainMenuSceneConfig } from "../../app/config/scenes/mainMenuSceneConfig";

describe("scene ad presentation", () => {
  test("keeps the banner out of the intro", () => {
    expect(gameIntroSceneConfig.ads.showBanner).toBe(false);
  });

  test("shows the banner in playable and menu scenes", () => {
    expect(mainMenuSceneConfig.ads.showBanner).toBe(true);
    expect(puzzleSceneConfig.ads.showBanner).toBe(true);
    expect(customPuzzleSceneConfig.ads.showBanner).toBe(true);
  });
});

test("identifies each scene in its own configuration", () => {
  expect(gameIntroSceneConfig.sceneName).toBe("gameIntro");
  expect(mainMenuSceneConfig.sceneName).toBe("mainMenu");
  expect(puzzleSceneConfig.sceneName).toBe("puzzle");
  expect(customPuzzleSceneConfig.sceneName).toBe("customPuzzle");
});

test("unlocks Challenge through configurable Casual progression", () => {
  expect(mainMenuSceneConfig.modes.default).toBe("casual");
  expect(mainMenuSceneConfig.modes.challengeUnlock.enabled).toBe(true);
  expect(mainMenuSceneConfig.modes.challengeUnlock.requiredCasualLevels)
    .toBeGreaterThan(0);
});

test("configures the bottom mode selector and background swipe", () => {
  expect(mainMenuSceneConfig.modeSelector.enabled).toBe(true);
  expect(mainMenuSceneConfig.modeSelector.revealAfterChallengeUnlock).toBe(true);
  expect(mainMenuSceneConfig.modeSelector.swipeBackground).toBe(true);
  expect(mainMenuSceneConfig.modeSelector.swipeThresholdPx).toBeGreaterThan(0);
  expect(mainMenuSceneConfig.modeSelector.horizontalIntentRatio).toBeGreaterThan(1);
});
