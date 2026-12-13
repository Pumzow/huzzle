import { Application, Container, Texture } from "pixi.js";
import {
  createCroppedResizedCanvas,
  loadImageFromUrl,
} from "@pumzow/game-engine";
import { gameConfig } from "../../config/gameConfig";
import { shuffledSlots } from "../../systems/puzzleLogic";
import { PuzzleBoardOptions } from "../../types/gameTypes";
import {
  createPuzzleBoardGeometry,
  type PuzzleBoardGeometry,
} from "./puzzleBoardGeometry";
import { PuzzleBoardEffects } from "./puzzleBoardEffects";
import { PuzzleBoardConnections } from "./puzzleBoardConnections";
import { PuzzleBoardInteraction } from "./puzzleBoardInteraction";
import { createPuzzleTiles } from "./puzzleTileFactory";

const TILE_TEXTURE_SIZE = gameConfig.pieces.textureSize;

type MountedPuzzleBoard = {
  destroy(): void;
  pause(): void;
  resume(): void;
  applyDebugScenario(groups: readonly number[][], moves: number): boolean;
  applyDebugMoves(moves: number): boolean;
  completeDebugPuzzle(): boolean;
};

function mountPuzzleBoard(
  host: HTMLDivElement,
  options: PuzzleBoardOptions
): MountedPuzzleBoard {
  const {
    imageUrl,
    gridSize,
    tileShape,
    scoring,
    random = Math.random,
    onProgress,
    onStart,
    onTilePickedUp,
    onTilePlaced,
    onTilesCombined,
    onReady,
  } = options;
  const cardConfig = gameConfig.pieces.shapes.find(
    ({ value }) => value === "card",
  );
  if (!cardConfig || !("aspectRatio" in cardConfig))
    throw new Error("Missing card aspect-ratio configuration.");
  const cardAspectRatio = cardConfig.aspectRatio;
  let disposed = false;
  let app: Application | null = null;
  let effects: PuzzleBoardEffects | null = null;
  let interaction: PuzzleBoardInteraction | null = null;
  let geometry: PuzzleBoardGeometry | null = null;
  let geometryWidth = 0;
  let geometryHeight = 0;
  let paused = false;
  let resizeObserver: ResizeObserver | null = null;
  let resizeFrame: number | null = null;

  const resizeRenderer = (): void => {
    if (disposed || !app) return;
    const width = host.clientWidth;
    const height = host.clientHeight;
    if (width <= 0 || height <= 0) return;
    app.renderer.resize(width, height);
    if (!interaction || !geometry) return;

    const nextWidth = app.screen.width;
    const nextHeight = app.screen.height;
    if (nextWidth === geometryWidth && nextHeight === geometryHeight) return;

    geometry = createPuzzleBoardGeometry({
      width: nextWidth,
      height: nextHeight,
      gridSize,
      tileShape,
      cardAspectRatio,
    });
    geometryWidth = nextWidth;
    geometryHeight = nextHeight;
    interaction.reflow(geometry);
    app.renderer.render(app.stage);
    onReady?.({
      x: geometry.boardX,
      y: geometry.boardY,
      width: geometry.boardWidth,
      height: geometry.boardHeight,
    });
  };

  const scheduleResize = (): void => {
    if (resizeFrame !== null) return;
    resizeFrame = requestAnimationFrame(() => {
      resizeFrame = null;
      resizeRenderer();
    });
  };

  const start = async () => {
    const application = new Application();
    await application.init({
      antialias: true,
      backgroundAlpha: 0,
      resizeTo: host,
      resolution: Math.min(Math.ceil(window.devicePixelRatio || 1), 2),
      autoDensity: true,
    });
    if (disposed) {
      application.destroy(true, { children: true, texture: true });
      return;
    }
    app = application;
    if (paused) app.ticker.stop();
    host.appendChild(app.canvas);
    resizeObserver = new ResizeObserver(scheduleResize);
    resizeObserver.observe(host);
    resizeRenderer();

    const image = await loadImageFromUrl(imageUrl);
    if (disposed || !app) return;
    resizeRenderer();

    const isCard = tileShape === "card";
    const textureHeight = gridSize * TILE_TEXTURE_SIZE;
    const textureWidth = isCard
      ? Math.round(textureHeight * cardAspectRatio)
      : textureHeight;
    const normalizedImage = createCroppedResizedCanvas(
      image,
      textureWidth,
      textureHeight,
    );
    const baseTexture = Texture.from(normalizedImage);
    const width = app.screen.width;
    const height = app.screen.height;
    const initialGeometry = createPuzzleBoardGeometry({
      width,
      height,
      gridSize,
      tileShape,
      cardAspectRatio,
    });
    geometry = initialGeometry;
    geometryWidth = width;
    geometryHeight = height;
    const {
      boardWidth,
      boardHeight,
      boardX,
      boardY,
    } = initialGeometry;
    const initialState = options.initialState;
    const initialSlots = initialState
      ? [...initialState.slots]
      : shuffledSlots(gridSize, random);

    const tileLayer = new Container();
    const dragLayer = new Container();
    const dragOutlineLayer = new Container();
    const connectionEffectLayer = new Container();
    dragOutlineLayer.eventMode = "none";
    connectionEffectLayer.eventMode = "none";
    app.stage.addChild(
      tileLayer,
      connectionEffectLayer,
      dragLayer,
      dragOutlineLayer
    );

    effects = new PuzzleBoardEffects(initialGeometry, dragOutlineLayer);
    const boardEffects = effects;
    const { tiles, occupancy } = createPuzzleTiles({
      baseTexture,
      textureWidth,
      textureHeight,
      gridSize,
      initialSlots,
      geometry: initialGeometry,
      tileLayer,
      connectionEffectLayer,
    });
    const connections = new PuzzleBoardConnections(
      tiles,
      occupancy,
      gridSize,
      initialGeometry,
      boardEffects,
      (connectedTileCount) => onTilesCombined?.(connectedTileCount),
    );
    interaction = new PuzzleBoardInteraction({
      stage: app.stage,
      tileLayer,
      dragLayer,
      tiles,
      occupancy,
      gridSize,
      initialSlots,
      initialState,
      random,
      scoring,
      geometry: initialGeometry,
      effects: boardEffects,
      connections,
      onProgress,
      onStart,
      onTilePickedUp,
      onTilePlaced,
    });
    const boardInteraction = interaction;
    tiles.forEach((tile) => boardInteraction.bindTile(tile));

    boardInteraction.bindStage();
    boardInteraction.reportInitialState();
    app.renderer.render(app.stage);
    onReady?.({
      x: boardX,
      y: boardY,
      width: boardWidth,
      height: boardHeight,
    });
  };

  start().catch((error) => {
    if (host && !disposed) {
      host.innerHTML = `<p class="loading">${
        error instanceof Error ? error.message : "Unable to start puzzle."
      }</p>`;
      onReady?.(null);
    }
  });

  return {
    pause: () => {
      paused = true;
      app?.ticker.stop();
    },
    resume: () => {
      paused = false;
      app?.ticker.start();
    },
    applyDebugScenario: (groups, moves) =>
      interaction?.applyDebugScenario(groups, moves) ?? false,
    applyDebugMoves: (moves) => interaction?.applyDebugMoves(moves) ?? false,
    completeDebugPuzzle: () => interaction?.completeDebugPuzzle() ?? false,
    destroy: () => {
      disposed = true;
      resizeObserver?.disconnect();
      resizeObserver = null;
      if (resizeFrame !== null) cancelAnimationFrame(resizeFrame);
      resizeFrame = null;
      interaction?.destroy();
      interaction = null;
      effects?.destroy();
      effects = null;
      if (app) {
        app.destroy(true, { children: true, texture: true });
        app = null;
      }
      host.replaceChildren();
    },
  };
}

export class PuzzleBoard {
  private readonly mounted: MountedPuzzleBoard;

  constructor(host: HTMLDivElement, options: PuzzleBoardOptions) {
    this.mounted = mountPuzzleBoard(host, options);
  }

  applyDebugScenario(groups: readonly number[][], moves: number): boolean {
    return this.mounted.applyDebugScenario(groups, moves);
  }

  applyDebugMoves(moves: number): boolean {
    return this.mounted.applyDebugMoves(moves);
  }

  completeDebugPuzzle(): boolean {
    return this.mounted.completeDebugPuzzle();
  }

  pause(): void {
    this.mounted.pause();
  }

  resume(): void {
    this.mounted.resume();
  }

  destroy(): void {
    this.mounted.destroy();
  }
}
