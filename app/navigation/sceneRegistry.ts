import * as Engine from "@pumzow/game-engine";
import { CustomPuzzleScene } from "../scenes/customPuzzleScene";
import { GameIntroScene } from "../scenes/gameIntroScene";
import { MainMenuScene } from "../scenes/mainMenuScene";
import { PuzzleScene } from "../scenes/puzzleScene";
import type { Scene, SceneRoutes } from "../types/sceneTypes";

export const sceneRegistry = {
  gameIntro: GameIntroScene,
  mainMenu: MainMenuScene,
  puzzle: PuzzleScene,
  customPuzzle: CustomPuzzleScene,
} satisfies Engine.Types.SceneRegistry<SceneRoutes, Scene>;
