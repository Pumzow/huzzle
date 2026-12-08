import { huzzle } from "drygon-huzzle-rules";

import type { PuzzleScoringConfig, TileShape } from "../../types/gameTypes";

export const puzzleSceneConfig = {
  sceneName: "puzzle",
  ads: {
    showBanner: true,
  },
  enabledShapes: [
    { value: "square", weight: 7 },
    { value: "card", weight: 5 },
    { value: "verticalHexagon", weight: 2 },
  ] as const satisfies readonly TileShape[],
  levels: {
    requestTimeout: 8,
    selectionMode: "sequence",
    gridSizeSequence: huzzle.config.gridSizeSequence,
    useLevelIdSeed: true,
  },
  scoring: {
    startingStars: huzzle.config.maximumStars,
    pointsPerStar: huzzle.config.pointsPerStar,
    gridSizeMultipliers: huzzle.config.gridSizeMultipliers,
    tileShapeMultipliers: huzzle.config.tileShapeMultipliers,
    baseTime: 20,
    secondsPerStartingSet: 7,
    moveAllowanceMultiplier: .5,
    minimumFreeMoves: 4,
  } as const satisfies PuzzleScoringConfig,
  components: {
    header: {
      enabled: true,
    },
    board: {
      enabled: true,
    },
    hud: {
      enabled: true,
      showMoves: true,
      showTimer: true,
      showStars: false,
      intro: {
        enabled: true,
        holdDuration: 1.5,
        transitionDuration: .55,
      },
    },
    controls: {
      enabled: false,
      allowImageUpload: true,
      allowShapeSelection: true,
      allowGridSelection: true,
      allowRestart: false,
    },
    targetHint: {
      enabled: true,
      visibleOn: ["android"],
      allowUse: true,
    },
    completionModal: {
      enabled: true,
      allowNextLevel: true,
      allowShuffle: false,
    },
  },
} as const;
