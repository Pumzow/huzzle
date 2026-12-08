import { describe, expect, test } from "bun:test";
import { createPuzzleBoardGeometry } from "../../app/gameplay/puzzle/puzzleBoardGeometry";
import type { TileShapeTypes } from "../../app/types/gameTypes";

const boardOptions = {
  width: 900,
  height: 700,
  gridSize: 4 as const,
  cardAspectRatio: 3 / 4,
};

describe("puzzle board geometry", () => {
  test.each([2, 3, 5, 7, 9, 11, 16])("supports a square grid with %s tiles per side", (gridSize) => {
    const geometry = createPuzzleBoardGeometry({ ...boardOptions, gridSize, tileShape: "square" });
    expect(geometry.gridWidth).toBe(geometry.gridHeight);
    expect(geometry.tileWidth).toBeGreaterThan(0);
    for (let slot = 0; slot < gridSize ** 2; slot++) {
      expect(geometry.coordinateToSlot(geometry.slotCoordinate(slot))).toBe(slot);
    }
  });
  test.each([
    "square",
    "card",
    "hexagon",
    "verticalHexagon",
    "octagon",
  ] satisfies TileShapeTypes[])(
    "maps every %s coordinate back to its slot",
    (tileShape) => {
      const geometry = createPuzzleBoardGeometry({
        ...boardOptions,
        tileShape,
      });

      for (let slot = 0; slot < boardOptions.gridSize ** 2; slot += 1) {
        expect(geometry.coordinateToSlot(geometry.slotCoordinate(slot))).toBe(
          slot,
        );
      }
    },
  );

  test("keeps card tiles and their board portrait", () => {
    const geometry = createPuzzleBoardGeometry({
      ...boardOptions,
      tileShape: "card",
    });

    expect(geometry.tileHeight).toBeGreaterThan(geometry.tileWidth);
    expect(geometry.gridHeight).toBeGreaterThan(geometry.gridWidth);
  });

  test("keeps square tiles and their board square", () => {
    const geometry = createPuzzleBoardGeometry({
      ...boardOptions,
      tileShape: "square",
    });

    expect(geometry.tileHeight).toBe(geometry.tileWidth);
    expect(geometry.gridHeight).toBe(geometry.gridWidth);
  });

  test.each([160, 320, 568, 1024])(
    "fits and centers every tile shape in a %s-pixel portrait host",
    (width) => {
      const height = Math.round(width * 1.65);
      const shapes = [
        "square",
        "card",
        "hexagon",
        "verticalHexagon",
        "octagon",
      ] satisfies TileShapeTypes[];

      for (const tileShape of shapes) {
        const geometry = createPuzzleBoardGeometry({
          width,
          height,
          gridSize: 8,
          tileShape,
          cardAspectRatio: 3 / 4,
        });
        expect(geometry.boardX).toBeGreaterThanOrEqual(0);
        expect(geometry.boardY).toBeGreaterThanOrEqual(0);
        expect(geometry.boardX + geometry.boardWidth).toBeLessThanOrEqual(width);
        expect(geometry.boardY + geometry.boardHeight).toBeLessThanOrEqual(height);
        expect(Math.abs(geometry.boardX - (width - geometry.boardWidth) / 2)).toBeLessThanOrEqual(1);
        expect(Math.abs(geometry.boardY - (height - geometry.boardHeight) / 2)).toBeLessThanOrEqual(1);
      }
    },
  );

  test.each([320, 568, 1024])(
    "fits and centers every tile shape in a %s-pixel landscape host",
    (width) => {
      const height = Math.round(width * 0.56);
      const shapes = [
        "square",
        "card",
        "hexagon",
        "verticalHexagon",
        "octagon",
      ] satisfies TileShapeTypes[];

      for (const tileShape of shapes) {
        const geometry = createPuzzleBoardGeometry({
          width,
          height,
          gridSize: 8,
          tileShape,
          cardAspectRatio: 3 / 4,
        });
        expect(geometry.boardX).toBeGreaterThanOrEqual(0);
        expect(geometry.boardY).toBeGreaterThanOrEqual(0);
        expect(geometry.boardX + geometry.boardWidth).toBeLessThanOrEqual(width);
        expect(geometry.boardY + geometry.boardHeight).toBeLessThanOrEqual(height);
      }
    },
  );
});
