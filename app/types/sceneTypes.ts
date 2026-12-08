import type { PuzzleSceneOptions } from "./puzzleSceneTypes";
import type { DebugSceneTarget } from "./debugTypes";
import type * as Engine from "@pumzow/game-engine";

export type SceneRoutes = {
  gameIntro: [];
  mainMenu: [];
  puzzle: [options?: PuzzleSceneOptions];
  customPuzzle: [initialImageFile: File];
};

export type SceneRoute = keyof SceneRoutes;

export type Scene = DebugSceneTarget & Engine.Types.Scene;
