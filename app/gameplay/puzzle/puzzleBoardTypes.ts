import type { Container, Graphics, Sprite } from "pixi.js";
import type { Position } from "@pumzow/game-engine";

export type PuzzleTile = {
  row: number;
  col: number;
  group: number;
  slot: number;
  view: Container;
  sprite: Sprite;
  mask: Graphics | null;
  outline: Graphics;
  connectionOutline: Graphics;
};

export type GridCoordinate = { q: number; r: number };

export type ActivePuzzleDrag = {
  anchor: PuzzleTile;
  members: PuzzleTile[];
  start: Position;
  origins: Map<PuzzleTile, Position>;
  pointerCaptureTarget?: EventTarget & {
    hasPointerCapture(pointerId: number): boolean;
    releasePointerCapture(pointerId: number): void;
  };
};
