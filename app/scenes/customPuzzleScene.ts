import { customPuzzleSceneConfig } from "../config/scenes/customPuzzleSceneConfig";
import type { SceneNavigator } from "../types/sceneTypes";
import { PuzzleScene } from "./puzzleScene";

export class CustomPuzzleScene extends PuzzleScene {
  constructor(root: HTMLElement, navigator: SceneNavigator, initialImageFile: File) {
    super(root, navigator, { initialImageFile }, customPuzzleSceneConfig);
  }
}
