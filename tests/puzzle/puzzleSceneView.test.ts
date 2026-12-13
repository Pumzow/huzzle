import { expect, test } from "bun:test";
import {
  boardAspectFor,
  calculatePuzzleColumnLayout,
  puzzleLevelLabel,
} from "../../app/layouts/puzzleSceneLayout";

test("calculates board aspect ratios for each puzzle layout", () => {
  expect(boardAspectFor("square", 4)).toBe(1);
  expect(boardAspectFor("card", 4)).toBe(0.75);
  expect(boardAspectFor("hexagon", 4)).toBeLessThan(1);
  expect(boardAspectFor("verticalHexagon", 4)).toBeGreaterThan(1);
  expect(boardAspectFor("octagon", 4)).toBe(1);
});

test("formats puzzle levels without exposing the selected mode", () => {
  expect(puzzleLevelLabel(undefined)).toBe("Level …");
  expect(puzzleLevelLabel(0)).toBe("Level 1");
  expect(puzzleLevelLabel(14)).toBe("Level 15");
});

test("fits portrait boards within the height left after actions and HUD", () => {
  const layout = calculatePuzzleColumnLayout({
    width: 390,
    height: 380,
    actionsHeight: 50,
    toolbarHeight: 60,
    aspect: boardAspectFor("card", 8),
    landscape: false,
    sidebarWidth: 180,
    sidebarGap: 16,
  });

  expect(layout.columnWidth).toBe(202.5);
  expect(layout.boardWidth).toBe(202.5);
  expect(layout.boardWidth / boardAspectFor("card", 8)).toBe(270);
});

test("keeps the landscape board centered between balanced side panels", () => {
  const layout = calculatePuzzleColumnLayout({
    width: 800,
    height: 360,
    actionsHeight: 56,
    toolbarHeight: 90,
    aspect: boardAspectFor("square", 6),
    landscape: true,
    sidebarWidth: 200,
    sidebarGap: 24,
  });

  expect(layout.columnWidth).toBe(800);
  expect(layout.boardWidth).toBe(352);
  expect(layout.columnWidth).toBe(layout.boardWidth + 2 * 200 + 2 * 24);
});

test("does not spread the landscape HUD to the far edge on wide screens", () => {
  const layout = calculatePuzzleColumnLayout({
    width: 2400,
    height: 900,
    actionsHeight: 56,
    toolbarHeight: 90,
    aspect: 1,
    landscape: true,
    sidebarWidth: 320,
    sidebarGap: 32,
  });

  expect(layout.boardWidth).toBe(900);
  expect(layout.columnWidth).toBe(1604);
  expect(layout.columnWidth).toBeLessThan(2400);
});

test("fits portrait-shaped boards in a landscape viewport without distorting them", () => {
  const aspect = boardAspectFor("card", 6);
  const layout = calculatePuzzleColumnLayout({
    width: 720,
    height: 360,
    actionsHeight: 40,
    toolbarHeight: 70,
    aspect,
    landscape: true,
    sidebarWidth: 180,
    sidebarGap: 20,
  });

  expect(layout.boardWidth).toBe(270);
  expect(layout.boardWidth / aspect).toBe(360);
});
