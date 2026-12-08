import { customPuzzleSceneConfig } from "../config/scenes/customPuzzleSceneConfig";
import { PuzzleScene } from "./puzzleScene";

export class CustomPuzzleScene extends PuzzleScene {
  constructor(root: HTMLElement, initialImageFile: File) {
    super(root, { initialImageFile }, customPuzzleSceneConfig);
  }
}
