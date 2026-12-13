import { expect, test } from "bun:test";
import type { Container, FederatedPointerEvent } from "pixi.js";

import { PuzzleBoardInteraction } from "../../app/gameplay/puzzle/puzzleBoardInteraction";
import { createPuzzleBoardGeometry } from "../../app/gameplay/puzzle/puzzleBoardGeometry";
import type { PuzzleProgress } from "../../app/types/gameTypes";
import type { PuzzleTile } from "../../app/gameplay/puzzle/puzzleBoardTypes";

test("allows only one tile drag at a time and restores interaction after cancellation", () => {
  let firstPointerDown: ((event: FederatedPointerEvent) => void) | undefined;
  let secondPointerDown: ((event: FederatedPointerEvent) => void) | undefined;
  let returnedToBoard = 0;
  let movedToDragLayer = 0;
  let reported = 0;
  let pickups = 0;
  let capturedPointer: number | null = null;
  const pointerCaptureTarget = {
    setPointerCapture: (pointerId: number) => { capturedPointer = pointerId; },
    hasPointerCapture: (pointerId: number) => capturedPointer === pointerId,
    releasePointerCapture: (pointerId: number) => {
      if (capturedPointer === pointerId) capturedPointer = null;
    },
  };
  const firstView = {
    x: 12,
    y: 24,
    cursor: "grab",
    on: (event: string, handler: (pointerEvent: FederatedPointerEvent) => void) => {
      if (event === "pointerdown") firstPointerDown = handler;
    },
  } as unknown as Container;
  const firstTile = {
    row: 0,
    col: 0,
    group: 0,
    slot: 0,
    view: firstView,
  } as PuzzleTile;
  const secondView = {
    x: 48,
    y: 24,
    cursor: "grab",
    on: (event: string, handler: (pointerEvent: FederatedPointerEvent) => void) => {
      if (event === "pointerdown") secondPointerDown = handler;
    },
  } as unknown as Container;
  const secondTile = {
    row: 0,
    col: 1,
    group: 1,
    slot: 1,
    view: secondView,
  } as PuzzleTile;

  const interaction = new PuzzleBoardInteraction({
    stage: {} as Container,
    tileLayer: { addChild: () => { returnedToBoard += 1; } } as unknown as Container,
    dragLayer: { addChild: () => { movedToDragLayer += 1; } } as unknown as Container,
    tiles: [firstTile, secondTile],
    occupancy: [firstTile, secondTile, undefined, undefined],
    gridSize: 2,
    initialSlots: [0, 1, 2, 3],
    random: Math.random,
    scoring: {
      startingStars: 3,
      pointsPerStar: 100,
      gridSizeMultipliers: {},
      tileShapeMultipliers: {},
      baseTime: 20,
      secondsPerStartingSet: 7,
      moveAllowanceMultiplier: 0.5,
      minimumFreeMoves: 4,
    },
    geometry: {} as never,
    effects: {
      stopConnectionPulsesFor: () => undefined,
      stopTileMotion: () => undefined,
      moveOutlineToDragLayer: () => undefined,
      attachOutlineToTile: () => undefined,
      moveTilesToSlots: (members: PuzzleTile[], animate: boolean, settled: (member: PuzzleTile) => void) => {
        expect(animate).toBe(false);
        members.forEach(settled);
      },
    } as never,
    connections: {
      membersFor: (tile: PuzzleTile) => [tile],
      recompute: () => ({ groups: 1, won: false }),
      markReported: () => undefined,
    } as never,
    onProgress: () => { reported += 1; },
    onStart: () => undefined,
    onTilePickedUp: () => { pickups += 1; },
  });
  interaction.bindTile(firstTile);
  interaction.bindTile(secondTile);

  firstPointerDown?.({
    pointerId: 1,
    global: { x: 20, y: 30 },
    nativeEvent: { target: pointerCaptureTarget },
  } as unknown as FederatedPointerEvent);
  expect(firstView.cursor).toBe("grabbing");
  expect(capturedPointer).toBe(1);
  expect(pickups).toBe(1);

  secondPointerDown?.({
    pointerId: 2,
    global: { x: 55, y: 30 },
  } as FederatedPointerEvent);
  expect(secondView.cursor).toBe("grab");
  expect(capturedPointer).toBe(1);
  expect(pickups).toBe(1);

  interaction.cancelActiveDrags();

  expect(firstView.cursor).toBe("grab");
  expect(capturedPointer).toBeNull();
  expect(returnedToBoard).toBe(1);
  expect(reported).toBe(1);

  firstPointerDown?.({ pointerId: 3, global: { x: 25, y: 35 } } as FederatedPointerEvent);
  expect(firstView.cursor).toBe("grabbing");
  expect(movedToDragLayer).toBe(2);
  expect(pickups).toBe(2);
});

test("reflows existing tiles after viewport changes without losing puzzle progress", () => {
  const gridSize = 2 as const;
  const initialSlots = [1, 0, 2, 3];
  let pointerDown: ((event: FederatedPointerEvent) => void) | undefined;
  const position = () => ({
    x: 0,
    y: 0,
    set(x: number, y: number) {
      this.x = x;
      this.y = y;
    },
  });
  const scale = () => ({
    x: 1,
    y: 1,
    set(value: number) {
      this.x = value;
      this.y = value;
    },
  });
  const tiles = initialSlots.map((slot, index) => ({
    row: Math.floor(index / gridSize),
    col: index % gridSize,
    group: index,
    slot,
    view: {
      position: position(),
      scale: scale(),
      hitArea: null,
      cursor: "grab",
      on: (event: string, handler: (pointerEvent: FederatedPointerEvent) => void) => {
        if (event === "pointerdown") pointerDown = handler;
      },
    },
    sprite: { position: position(), width: 0, height: 0 },
    mask: null,
    outline: { position: position(), scale: scale() },
    connectionOutline: { position: position(), scale: scale() },
  })) as unknown as PuzzleTile[];
  const geometryFor = (width: number, height: number) =>
    createPuzzleBoardGeometry({
      width,
      height,
      gridSize,
      tileShape: "square",
      cardAspectRatio: 3 / 4,
    });
  let connectionGeometry = geometryFor(320, 480);
  let effectsGeometry = connectionGeometry;
  let progress: PuzzleProgress | null = null;
  const occupancy: Array<PuzzleTile | undefined> = Array(4);
  tiles.forEach((tile) => { occupancy[tile.slot] = tile; });
  const interaction = new PuzzleBoardInteraction({
    stage: {} as never,
    tileLayer: { addChild: () => undefined } as never,
    dragLayer: { addChild: () => undefined } as never,
    tiles,
    occupancy,
    gridSize,
    initialSlots,
    initialState: {
      slots: initialSlots,
      moves: 4,
      groups: 2,
      startingGroups: 4,
      moveLimit: 12,
      started: true,
    },
    random: () => 0.5,
    scoring: {
      startingStars: 3,
      pointsPerStar: 100,
      gridSizeMultipliers: {},
      tileShapeMultipliers: {},
      baseTime: 20,
      secondsPerStartingSet: 7,
      moveAllowanceMultiplier: 0.5,
      minimumFreeMoves: 4,
    },
    geometry: geometryFor(320, 480),
    effects: {
      stopConnectionPulsesFor: () => undefined,
      stopTileMotion: () => undefined,
      moveOutlineToDragLayer: () => undefined,
      attachOutlineToTile: () => undefined,
      moveTilesToSlots: (
        members: PuzzleTile[],
        _animate: boolean,
        settled: (member: PuzzleTile) => void,
      ) => members.forEach(settled),
      setGeometry: (geometry) => { effectsGeometry = geometry; },
    } as never,
    connections: {
      membersFor: (tile) => [tile],
      setGeometry: (geometry) => { connectionGeometry = geometry; },
      recompute: () => ({ groups: 3, won: false, connectedTileCount: 0 }),
      markReported: () => undefined,
    } as never,
    onProgress: (nextProgress) => { progress = nextProgress; },
    onStart: () => undefined,
  });

  interaction.bindTile(tiles[0]!);
  pointerDown?.({
    pointerId: 7,
    global: { x: 10, y: 10 },
  } as FederatedPointerEvent);
  expect(tiles[0]?.view.cursor).toBe("grabbing");

  const resizedGeometry = geometryFor(760, 300);
  interaction.reflow(resizedGeometry);
  expect(tiles[0]?.view.cursor).toBe("grab");
  const secondResizeGeometry = geometryFor(640, 280);
  interaction.reflow(secondResizeGeometry);

  expect(progress).toMatchObject({
    slots: initialSlots,
    moves: 4,
    groups: 3,
    startingGroups: 4,
    moveLimit: 12,
    won: false,
  });
  expect(connectionGeometry).toBe(secondResizeGeometry);
  expect(effectsGeometry).toBe(secondResizeGeometry);
  expect(tiles[0]?.view.position.x).toBe(
    secondResizeGeometry.slotPosition(initialSlots[0]!).x,
  );
  expect(tiles[0]?.view.position.y).toBe(
    secondResizeGeometry.slotPosition(initialSlots[0]!).y,
  );
  expect(tiles[0]?.sprite.width).toBe(secondResizeGeometry.tileWidth);
});
