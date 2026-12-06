import type { PuzzleSceneOptions } from "./puzzleSceneTypes";
import type { DebugSceneTarget } from "./debugTypes";

export type SceneRoutes = {
  gameIntro: [];
  mainMenu: [];
  puzzle: [options?: PuzzleSceneOptions];
  customPuzzle: [initialImageFile: File];
};

export type SceneRoute = keyof SceneRoutes;

export interface SceneNavigator {
  navigate<Route extends SceneRoute>(
    route: Route,
    ...args: SceneRoutes[Route]
  ): void;
  navigateWhenReady<Route extends SceneRoute>(
    route: Route,
    ...args: SceneRoutes[Route]
  ): Promise<void>;
  refreshHeader(): void;
}

export type Scene = DebugSceneTarget & {
  destroy(): void;
  ready?: Promise<void>;
};

export type SceneType<Route extends SceneRoute> = {
  new (
    root: HTMLElement,
    navigator: SceneNavigator,
    ...args: SceneRoutes[Route]
  ): Scene;
};

export type SceneRegistry = {
  [Route in SceneRoute]: SceneType<Route>;
};
