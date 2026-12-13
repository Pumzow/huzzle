import { huzzle } from "drygon-huzzle-rules";
import { AdsEventDefinitions, AdsManager, GameTimer, HapticController, NetworkStatusManager, SceneManager, eventsManager, wait } from "@pumzow/game-engine";
import type { Bounds } from "@pumzow/game-engine";
import { Capacitor } from "@capacitor/core";
import { appConfig } from "../config/appConfig";
import { CompletionModal } from "../components/puzzle/completionModal";
import { PuzzleControls } from "../components/puzzle/puzzleControls";
import { PuzzleHUD } from "../components/puzzle/puzzleHUD";
import { TargetHint } from "../components/puzzle/targetHint";
import { gameConfig } from "../config/gameConfig";
import { puzzleSceneConfig } from "../config/scenes/puzzleSceneConfig";
import { PuzzleAttemptController } from "../controllers/puzzle/puzzleAttemptController";
import { PuzzleLevelController } from "../controllers/puzzle/puzzleLevelController";
import { PuzzleBoard } from "../gameplay/puzzle/puzzleBoard";
import { PuzzleSceneLayout } from "../layouts/puzzleSceneLayout";
import { levelProgressStore } from "../services/levelProgressStore";
import { offlineLevelStore } from "../services/offlineLevelStore";
import type { LevelAttemptSnapshot } from "../services/levelAttemptStore";
import { createOfflineLevelImage } from "../systems/offlineLevelGenerator";
import { randomForLevel } from "../systems/levelDesign";
import type { LoadedLevel } from "../types/levelTypes";
import type {
  GridSize,
  PuzzleProgress,
  TileShapeTypes,
} from "../types/gameTypes";
import type {
  DebugPuzzleRuntimeState,
  DebugPuzzleScenario,
  DebugPuzzleState,
} from "../types/debugTypes";
import type { PlayerProgress } from "../types/progressTypes";
import { deviceCapabilities } from "../utils/deviceCapabilities";
import type {
  PuzzleSceneConfig,
  PuzzleSceneOptions,
} from "../types/puzzleSceneTypes";
import { eventDefinitions } from "../events/gameEventDefinitions";
import { levelModeStore } from "../services/levelModeStore";
import { BaseScene } from "./baseScene";

export type { PuzzleSceneConfig } from "../types/puzzleSceneTypes";

function emptyProgress(gridSize: GridSize): PuzzleProgress {
  return {
    slots: [],
    moves: 0,
    groups: gridSize * gridSize,
    won: false,
    startingGroups: 0,
    moveLimit: 0,
  };
}

export class PuzzleScene extends BaseScene<PuzzleSceneConfig> {
  private imageUrl = createOfflineLevelImage(0);
  private levelId: number | null = null;
  private offlineLevelIndex: number | null = null;
  private onlineResumeLevelId: number | undefined;
  private serverReplay = false;
  private gridSize = gameConfig.grid.defaultSize;
  private tileShape = gameConfig.pieces.defaultShape;
  private pendingGridSize = this.gridSize;
  private pendingTileShape = this.tileShape;
  private pendingImageFile: File | null = null;
  private progress = emptyProgress(this.gridSize);
  private targetHintUsed = false;
  private targetHintVisible = false;
  private targetHintBounds: Bounds | null = null;
  private objectUrl: string | null = null;
  private board: PuzzleBoard | null = null;
  private hud: PuzzleHUD | null = null;
  private controls: PuzzleControls | null = null;
  private targetHint: TargetHint | null = null;
  private completionModal: CompletionModal | null = null;
  private completionSave: Promise<void> | null = null;
  private nextLevelPreload: Promise<LoadedLevel | null> | null = null;
  private restoredAttempt: LevelAttemptSnapshot | null = null;
  private pointsAwarded = 0;
  private isCheater = false;
  private debugStarsOverride: number | null = null;
  private pendingDebugScenario: DebugPuzzleScenario | null = null;
  private debugScenarioActive = false;
  private readonly debugStateListeners = new Set<
    (state: DebugPuzzleState) => void
  >();
  private loadingNextLevel = false;
  private readyResolved = false;
  private shouldPlayHudIntroAfterTransition = false;
  private readonly layout: PuzzleSceneLayout;
  private readonly attempts = new PuzzleAttemptController();
  private readonly timer = new GameTimer();
  private readonly handleTimerChange = () => {
    this.saveCurrentAttempt();
    this.updateComponents();
  };
  private settingsOpen = false;
  private appPaused = typeof document !== "undefined" &&
    (document.visibilityState !== "visible" ||
      (!Capacitor.isNativePlatform() && !document.hasFocus()));
  private readonly handlePuzzleSettingsVisibilityChanged = ({
    isOpen,
  }: { isOpen: boolean }) => {
    this.settingsOpen = isOpen;
    this.syncTimerState();
  };
  private readonly handleGamePaused = () => {
    this.appPaused = true;
    this.board?.pause();
    this.syncTimerState();
  };
  private readonly handleGameResumed = () => {
    this.appPaused = false;
    if (this.isActive) this.board?.resume();
    this.syncTimerState();
  };
  private readonly levels: PuzzleLevelController | null;
  readonly ready: Promise<void>;
  private resolveReady: () => void = () => undefined;

  constructor(
    root: HTMLElement,
    private readonly options: PuzzleSceneOptions = {},
    config: PuzzleSceneConfig = puzzleSceneConfig,
  ) {
    super(root, config);
    this.ready = new Promise((resolve) => {
      this.resolveReady = resolve;
    });
    this.timer.addEventListener("change", this.handleTimerChange);
    eventsManager.on(eventDefinitions.GamePaused, this.handleGamePaused);
    eventsManager.on(eventDefinitions.GameResumed, this.handleGameResumed);
    this.levels = this.config.levels
      ? new PuzzleLevelController(this.config.levels)
      : null;
    this.onlineResumeLevelId = options.currentLevelId;
    const initialLevelId =
      options.offlineLevelIndex === undefined
        ? options.preparedLevel?.id ?? options.currentLevelId
        : undefined;
    if (initialLevelId !== undefined) this.applyLevelDesign(initialLevelId);
    if (options.offlineLevelIndex !== undefined) {
      this.offlineLevelIndex = Math.max(
        0,
        Math.trunc(options.offlineLevelIndex)
      );
      this.applyLevelDesign(this.offlineLevelIndex);
      this.imageUrl = createOfflineLevelImage(this.offlineLevelIndex);
    }
    if (options.initialImageFile) {
      this.objectUrl = URL.createObjectURL(options.initialImageFile);
      this.imageUrl = this.objectUrl;
    }
    this.layout = new PuzzleSceneLayout(
      root,
      this.config,
      initialLevelId,
      this.tileShape,
      this.gridSize
    );
    if (this.offlineLevelIndex !== null) {
      this.layout.renderOfflineLevelLabel(this.offlineLevelIndex);
      this.restoreLevelAttempt();
    }

    const components = this.config.components;
    if (deviceCapabilities.isVisible(components.hud)) {
      this.hud = new PuzzleHUD(root, components.hud);
    }
    if (deviceCapabilities.isVisible(components.controls)) {
      this.controls = new PuzzleControls(
        root,
        { ...components.controls, enabledShapes: this.config.enabledShapes },
        {
          onImageUpload: (file) => this.handleUpload(file),
          onShapeChange: (shape) => this.changeTileShape(shape),
          onGridChange: (size) => this.changeGridSize(size),
          onRestart: () => this.applySettingsAndShuffle(),
        }
      );
    }
    if (
      deviceCapabilities.isVisible(components.board) &&
      deviceCapabilities.isVisible(components.targetHint)
    ) {
      this.targetHint = new TargetHint(
        root,
        () => this.unlockTargetHint(),
        () => this.showTargetHint(),
        () => this.hideTargetHint()
      );
    }
    if (deviceCapabilities.isVisible(components.completionModal)) {
      this.completionModal = new CompletionModal(root, {
        onNextLevel: this.loadNextLevel,
        onShuffle: () => this.resetChallenge(),
        onStarShown: (starNumber) =>
          eventsManager.emit(eventDefinitions.CompletionStarShown, { starNumber }),
      });
    }

    this.updateComponents();
    this.initializeBoard();
  }

  override onEnter(): void {
    if (this.options.mode) levelModeStore.select(this.options.mode);
    super.onEnter();
    if (!this.isActive) return;
    eventsManager.on(AdsEventDefinitions.AdStarted, this.syncTimerState);
    eventsManager.on(AdsEventDefinitions.AdFinished, this.syncTimerState);
    eventsManager.on(
      eventDefinitions.PuzzleSettingsVisibilityChanged,
      this.handlePuzzleSettingsVisibilityChanged,
    );
    this.appPaused = document.visibilityState !== "visible" ||
      (!Capacitor.isNativePlatform() && !document.hasFocus());
    if (this.appPaused) this.board?.pause();
    else this.board?.resume();
    window.addEventListener("pagehide", this.handlePageHide, { once: true });
    this.syncTimerState();
  }

  override onResize(): void {
    this.layout.resize();
  }

  getDebugPuzzleState(): DebugPuzzleState {
    return {
      gridSize: this.gridSize,
      tileShape: this.tileShape,
      moves: this.progress.moves,
      stars: this.stars,
      maximumStars: this.config.scoring.startingStars,
      timeRemaining: Math.max(0, this.timeLimit - this.timer.elapsed),
    };
  }

  subscribeDebugPuzzleState(
    listener: (state: DebugPuzzleState) => void
  ): () => void {
    this.debugStateListeners.add(listener);
    listener(this.getDebugPuzzleState());
    return () => this.debugStateListeners.delete(listener);
  }

  applyDebugPuzzleRuntime(state: Partial<DebugPuzzleRuntimeState>): void {
    this.debugScenarioActive = true;
    if (state.stars !== undefined) {
      this.debugStarsOverride = Math.max(
        0,
        Math.min(this.config.scoring.startingStars, Math.trunc(state.stars))
      );
    }
    if (state.timeRemaining !== undefined) {
      const elapsed = Math.max(
        0,
        this.timeLimit - Math.trunc(state.timeRemaining)
      );
      const shouldRun = this.timer.started || elapsed > 0;
      this.timer.restore(elapsed, shouldRun);
      this.syncTimerState();
    }
    if (state.moves !== undefined && this.board?.applyDebugMoves(state.moves))
      return;
    this.updateComponents();
  }

  completeDebugPuzzle(): void {
    this.debugScenarioActive = true;
    this.board?.completeDebugPuzzle();
  }

  playDebugHudIntro(): void {
    if (!this.isActive) return;
    this.hud?.playIntro();
  }

  protected override onAfterEnterTransition(): void {
    super.onAfterEnterTransition();
    if (!this.shouldPlayHudIntroAfterTransition) return;
    this.shouldPlayHudIntroAfterTransition = false;
    this.hud?.playIntro();
  }

  restartDebugPuzzle(): void {
    this.attempts.clear();
    this.resetChallenge(true);
  }

  applyDebugPuzzleScenario(scenario: DebugPuzzleScenario): void {
    this.attempts.clear();
    this.debugScenarioActive = true;
    this.pendingDebugScenario = scenario;
    this.debugStarsOverride = Math.max(
      0,
      Math.min(this.config.scoring.startingStars, Math.trunc(scenario.stars))
    );
    this.gridSize = scenario.gridSize;
    this.tileShape = scenario.tileShape;
    this.pendingGridSize = scenario.gridSize;
    this.pendingTileShape = scenario.tileShape;
    this.timer.reset();
    this.targetHintUsed = false;
    this.targetHintVisible = false;
    this.pointsAwarded = 0;
    this.isCheater = false;
    this.progress = emptyProgress(this.gridSize);
    this.layout.updateBoardLayout(this.tileShape, this.gridSize);
    this.updateComponents();
    this.createBoard();
  }

  onDebugProgressChanged(progress: PlayerProgress): void {
    this.isCheater = progress.isCheater;
    if (!this.levels || this.levelId === progress.currentLevel) return;
    SceneManager.current.discardPreparedScene();
    SceneManager.current.loadScene("puzzle", {
      currentLevelId: progress.currentLevel,
    });
  }

  onDebugOfflineModeChanged(enabled: boolean): void {
    const offlineLevelIndex = enabled
      ? offlineLevelStore.currentLevel
      : undefined;
    SceneManager.current.discardPreparedScene();
    SceneManager.current.loadScene("puzzle", {
      currentLevelId: this.onlineResumeLevelId ?? this.levelId ?? undefined,
      offlineLevelIndex,
    });
  }

  onDebugDeviceProfileChanged(): void {
    SceneManager.current.discardPreparedScene();
    SceneManager.current.loadScene("puzzle", {
      currentLevelId: this.onlineResumeLevelId ?? this.levelId ?? undefined,
      offlineLevelIndex: this.offlineLevelIndex ?? undefined,
    });
  }

  private loadNextLevel = async () => {
    if (!this.levels || !this.progress.won || this.loadingNextLevel) return;
    this.loadingNextLevel = true;
    try {
      if (this.canPlayInterstitialAd())
        await AdsManager.current.showInterstitial();
      if (this.isDestroyed) return;
      const [, preparedLevel] = await Promise.all([
        this.completionSave,
        this.nextLevelPreload,
      ]);
      if (this.isDestroyed) return;
      const options = this.nextPuzzleOptions(preparedLevel);
      await SceneManager.current.loadScene("puzzle", options);
    } finally {
      if (!this.isDestroyed) this.loadingNextLevel = false;
    }
  };

  private async prepareNextPuzzleScene(): Promise<void> {
    const [, preparedLevel] = await Promise.all([
      this.completionSave,
      this.nextLevelPreload,
    ]);
    if (this.isDestroyed) return;
    let preparation: Promise<void>;
    try {
      preparation = SceneManager.current.prepareScene(
        "puzzle",
        this.nextPuzzleOptions(preparedLevel),
      );
    } catch (error) {
      console.warn("Could not prepare the next puzzle scene.", error);
      return;
    }
    preparation.catch((error: unknown) => {
      console.warn("Could not prepare the next puzzle scene.", error);
    });
  }

  private nextPuzzleOptions(
    preparedLevel: LoadedLevel | null,
  ): PuzzleSceneOptions {
    if (preparedLevel && !offlineLevelStore.isDebugForced) {
      return {
        currentLevelId: this.onlineResumeLevelId ?? preparedLevel.id,
        preparedLevel,
      };
    }
    return this.levelId === null
      ? {
          currentLevelId: this.onlineResumeLevelId,
          offlineLevelIndex: offlineLevelStore.currentLevel,
        }
      : {
          currentLevelId: this.levelId + 1,
          offlineLevelIndex: offlineLevelStore.currentLevel,
        };
  }

  private async initializeBoard(): Promise<void> {
    if (this.offlineLevelIndex !== null) {
      if (this.isDestroyed) return;
      this.updateComponents();
      await this.createBoard();
      return;
    }
    if (
      !this.options.initialImageFile &&
      this.levels &&
      !this.options.skipLevelLoad
    ) {
      const result = await this.levels.load(
        this.options.currentLevelId,
        this.options.preparedLevel
      );
      this.onlineResumeLevelId = result.currentLevelId;
      this.layout.renderLevelLabel(result.currentLevelId);
      if (result.level) this.applyLevel(result.level);
      else this.applyOfflineLevel(offlineLevelStore.currentLevel);
    }
    if (this.isDestroyed) return;
    this.updateComponents();
    await this.createBoard();
  }

  private applyLevel(level: LoadedLevel): void {
    this.levelId = level.id;
    this.offlineLevelIndex = null;
    this.serverReplay = level.isReplay === true;
    if (!this.serverReplay) this.onlineResumeLevelId = level.id;
    this.applyLevelDesign(level.id);
    this.restoreLevelAttempt();
    this.layout.updateBoardLayout(this.tileShape, this.gridSize);
    this.layout.renderLevelLabel(level.id);
    this.imageUrl = level.imageUrl;
  }

  private applyOfflineLevel(levelIndex: number): void {
    this.levelId = null;
    this.offlineLevelIndex = Math.max(0, Math.trunc(levelIndex));
    this.applyLevelDesign(this.offlineLevelIndex);
    this.imageUrl = createOfflineLevelImage(this.offlineLevelIndex);
    this.restoreLevelAttempt();
    this.layout.updateBoardLayout(this.tileShape, this.gridSize);
    this.layout.renderOfflineLevelLabel(this.offlineLevelIndex);
  }

  private restoreLevelAttempt(): void {
    const attemptId = this.attemptId;
    if (attemptId === null) return;
    const restored = this.attempts.restore(
      attemptId,
      this.gridSize,
      this.tileShape
    );
    this.restoredAttempt = restored?.snapshot ?? null;
    if (!restored) return;
    this.progress = restored.progress;
    this.timer.restore(restored.elapsed, restored.started);
    this.targetHintUsed = restored.hintUsed;
  }

  private saveCurrentAttempt(): void {
    if (this.debugScenarioActive) return;
    this.attempts.save({
      levelId: this.levelId,
      attemptId: this.attemptId,
      gridSize: this.gridSize,
      tileShape: this.tileShape,
      progress: this.progress,
      started: this.timer.started,
      elapsed: this.timer.elapsed,
      hintUsed: this.targetHintUsed,
    });
  }

  private get attemptId(): number | null {
    if (this.levelId !== null) return this.levelId;
    return this.offlineLevelIndex === null
      ? null
      : 1_000_000_000 + this.offlineLevelIndex;
  }

  private applyLevelDesign(levelId: number): void {
    if (!this.levels) return;
    const design = this.levels.designFor(levelId, this.config.enabledShapes);
    this.gridSize = design.gridSize;
    this.tileShape = design.tileShape;
    this.pendingGridSize = design.gridSize;
    this.pendingTileShape = design.tileShape;
  }

  private get timeLimit(): number {
    return this.progress.startingGroups
      ? this.config.scoring.baseTime +
          this.progress.startingGroups *
            this.config.scoring.secondsPerStartingSet
      : 0;
  }

  private get timeExpired(): boolean {
    return this.timeLimit > 0 && this.timer.elapsed > this.timeLimit;
  }

  private get stars(): number {
    if (this.debugStarsOverride !== null) return this.debugStarsOverride;
    const moveLimitExceeded =
      this.progress.moveLimit > 0 &&
      this.progress.moves > this.progress.moveLimit;
    return (
      this.config.scoring.startingStars -
      Number(this.timeExpired) -
      Number(moveLimitExceeded)
    );
  }

  private updateComponents(): void {
    const displayedSeconds = this.timeExpired
      ? this.timer.elapsed - this.timeLimit
      : Math.max(0, this.timeLimit - this.timer.elapsed);
    this.hud?.update({
      moves: this.progress.moves,
      moveLimit: this.progress.moveLimit,
      stars: this.stars,
      startingStars: this.config.scoring.startingStars,
      displayedSeconds,
      gameStarted: this.timer.started,
      timeExpired: this.timeExpired,
    });
    this.controls?.update(this.pendingGridSize, this.pendingTileShape);
    this.targetHint?.update({
      imageUrl: this.imageUrl,
      visible: this.targetHintVisible,
      used: this.targetHintUsed,
      won: this.progress.won,
      allowed: this.config.components.targetHint.allowUse,
      accessMode: (deviceCapabilities.isNativeDevice() || Capacitor.getPlatform() === "android") && appConfig.ads.enabled ? "ad" : "free",
      tileBounds: this.targetHintBounds,
    });
    this.completionModal?.update(
      this.progress.won,
      this.stars,
      this.config.scoring.startingStars,
      this.pointsAwarded,
      this.isCheater
    );
    const debugState = this.getDebugPuzzleState();
    this.debugStateListeners.forEach((listener) => listener(debugState));
  }

  private async createBoard(): Promise<void> {
    await this.layout.ready;
    if (this.isDestroyed) return;
    const host = this.layout.canvasHost;
    if (!host) {
      this.markReady();
      return;
    }
    this.board?.destroy();
    this.targetHintBounds = null;
    host.replaceChildren();
    host.setAttribute(
      "aria-label",
      `Interactive ${this.tileShape} ${this.gridSize} by ${this.gridSize} tile-swapping picture puzzle`
    );
    this.board = new PuzzleBoard(host, {
      imageUrl: this.imageUrl,
      gridSize: this.gridSize,
      tileShape: this.tileShape,
      scoring: this.config.scoring,
      initialState: this.restoredAttempt ?? undefined,
      random:
        this.offlineLevelIndex !== null
          ? randomForLevel(this.offlineLevelIndex, "offline-shuffle", true)
          : this.levelId === null || !this.config.levels
          ? Math.random
          : randomForLevel(
              this.levelId,
              "shuffle",
              this.config.levels.useLevelIdSeed
            ),
      onProgress: (progress) => this.handleProgress(progress),
      onStart: () => {
        if (!this.isActive) return;
        this.hud?.completeIntro();
        this.timer.start();
        this.syncTimerState();
      },
      onTilePickedUp: () => eventsManager.emit(eventDefinitions.TilePickedUp),
      onTilePlaced: () => eventsManager.emit(eventDefinitions.TilePlaced),
      onTilesCombined: (connectedTileCount) => {
        eventsManager.emit(eventDefinitions.TilesCombined, {
          connectedTileCount,
        });
        const haptics = gameConfig.haptics;
        HapticController.current?.play({
          duration:
            connectedTileCount >= haptics.largeConnection.minimumTiles
              ? haptics.largeConnection.duration
              : haptics.connection.duration,
        });
      },
      onReady: this.handleBoardReady,
    });
    if (!this.isActive || this.appPaused) this.board.pause();
    this.restoredAttempt = null;
    this.syncTimerState();
  }

  private handleProgress(progress: PuzzleProgress): void {
    const completedNow = progress.won && !this.progress.won;
    this.progress = progress;
    if (completedNow) {
      this.timer.stop();
      const perfect = this.stars === this.config.scoring.startingStars;
      eventsManager.emit(eventDefinitions.LevelCompleted, {
        levelId: this.levelId,
        offline: this.offlineLevelIndex !== null,
        stars: this.stars,
        perfect,
      });
      this.playCompletionHaptic(perfect);
      this.targetHintVisible = false;
      this.attempts.clear();
      this.isCheater =
        this.offlineLevelIndex === null
          ? this.levels?.isCheater ?? levelProgressStore.isCheater
          : false;
      const completionLevel = this.levelId === null ? null : this.levelId + 1;
      this.pointsAwarded =
        completionLevel === null ||
        completionLevel <= levelProgressStore.current.currentLevel ||
        this.serverReplay ||
        this.debugScenarioActive ||
        this.isCheater ||
        !huzzle.utils.isGridSize(this.gridSize)
          ? 0
          : huzzle.utils.pointsForCompletion(
              this.stars,
              this.gridSize,
              this.tileShape
            );
      this.completionSave = this.debugScenarioActive
        ? Promise.resolve()
        : this.saveCompletedLevel();
      this.nextLevelPreload = this.preloadNextLevel();
      this.prepareNextPuzzleScene().catch((error: unknown) => {
        console.warn("Could not prepare the next puzzle scene.", error);
      });
    } else {
      this.saveCurrentAttempt();
    }
    this.updateComponents();
  }

  private async playCompletionHaptic(perfect: boolean): Promise<void> {
    const controller = HapticController.current;
    if (!controller) return;
    const played = await controller.play(gameConfig.haptics.completion);
    if (!played || !perfect) return;
    await wait(gameConfig.haptics.perfectCompletion.delay);
    await controller.play({
      duration: gameConfig.haptics.perfectCompletion.duration,
    });
  }

  private markReady = () => {
    if (this.readyResolved) return;
    this.readyResolved = true;
    this.resolveReady();
  };

  private handleBoardReady = (tileBounds: Bounds | null) => {
    const firstReady = !this.readyResolved;
    this.targetHintBounds = tileBounds;
    this.updateComponents();
    const scenario = firstReady ? this.pendingDebugScenario : null;
    if (scenario && this.board) {
      this.pendingDebugScenario = null;
      this.board.applyDebugScenario(scenario.groups, scenario.moves);
      const elapsed = Math.max(0, this.timeLimit - scenario.timeRemaining);
      this.timer.restore(elapsed, elapsed > 0);
      this.syncTimerState();
      this.updateComponents();
    }
    if (
      firstReady &&
      !scenario &&
      !this.timer.started &&
      this.progress.moves === 0
    ) {
      this.shouldPlayHudIntroAfterTransition = true;
    }
    this.markReady();
  };

  private async saveCompletedLevel(): Promise<void> {
    if (this.offlineLevelIndex !== null) {
      offlineLevelStore.complete(this.offlineLevelIndex);
      return;
    }
    if (this.levelId === null || !this.levels) return;
    const completion = await this.levels.complete(
      this.levelId,
      this.stars,
      this.gridSize,
      this.tileShape
    );
    this.pointsAwarded = completion.pointsAwarded;
    this.isCheater = completion.isCheater;
    if (!this.isDestroyed) this.updateComponents();
  }

  private canPlayInterstitialAd(): boolean {
    if (
      !AdsManager.initialized ||
      this.options.initialImageFile ||
      !NetworkStatusManager.current.isOnline
    )
      return false;

    const mode = levelModeStore.current;
    const levelNumber = mode === "casual"
      ? this.offlineLevelIndex === null ? null : this.offlineLevelIndex + 1
      : this.levelId === null ? null : this.levelId + 1;
    if (levelNumber === null) return false;

    const adFrequency = appConfig.ads.interstitial[mode].everyCompletedLevels;
    return levelNumber % adFrequency === 0;
  }

  private preloadNextLevel(): Promise<LoadedLevel | null> {
    if (!this.levels || offlineLevelStore.isDebugForced)
      return Promise.resolve(null);
    if (this.levelId !== null) {
      return this.serverReplay
        ? this.levels.preloadReplay(this.levelId)
        : this.levels.preloadNext(this.levelId);
    }
    return this.onlineResumeLevelId === undefined
      ? Promise.resolve(null)
      : this.levels.preload(this.onlineResumeLevelId);
  }

  private async unlockTargetHint(): Promise<boolean> {
    if (!this.config.components.targetHint.allowUse || this.progress.won)
      return false;
    if (!this.targetHintUsed) {
      const access = !NetworkStatusManager.current.isOnline
        ? "unavailable"
        : deviceCapabilities.profile === "android"
        ? await new Promise<"rewarded">((resolve) => window.setTimeout(() => resolve("rewarded"), 350))
        : AdsManager.initialized
          ? await AdsManager.current.showRewarded()
          : "unavailable";
      if (access === "dismissed" || this.isDestroyed || this.progress.won)
        return false;
      this.targetHintUsed = true;
      this.saveCurrentAttempt();
      this.updateComponents();
    }
    return true;
  }

  private showTargetHint(): void {
    if (
      !this.config.components.targetHint.allowUse ||
      this.progress.won ||
      !this.targetHintUsed
    )
      return;
    this.targetHintVisible = true;
    this.updateComponents();
  }

  private hideTargetHint(): void {
    if (!this.targetHintVisible) return;
    this.targetHintVisible = false;
    this.updateComponents();
  }

  private changeGridSize(size: GridSize): void {
    this.pendingGridSize = size;
    this.controls?.update(this.pendingGridSize, this.pendingTileShape);
  }

  private changeTileShape(shape: TileShapeTypes): void {
    this.pendingTileShape = shape;
    this.controls?.update(this.pendingGridSize, this.pendingTileShape);
  }

  private applySettingsAndShuffle(): void {
    this.gridSize = this.pendingGridSize;
    this.tileShape = this.pendingTileShape;
    if (this.pendingImageFile) {
      if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = URL.createObjectURL(this.pendingImageFile);
      this.imageUrl = this.objectUrl;
      this.pendingImageFile = null;
    }
    this.layout.updateBoardLayout(this.tileShape, this.gridSize);
    this.resetChallenge();
    this.layout.closeSettingsPanel();
  }

  private resetChallenge(debugScenario = false): void {
    this.debugScenarioActive = debugScenario;
    this.debugStarsOverride = null;
    this.pendingDebugScenario = null;
    this.timer.reset();
    this.targetHintUsed = false;
    this.targetHintVisible = false;
    this.pointsAwarded = 0;
    this.isCheater = false;
    this.progress = emptyProgress(this.gridSize);
    this.updateComponents();
    this.createBoard();
  }

  private handleUpload(file: File): void {
    this.pendingImageFile = file;
  }

  private readonly syncTimerState = (): void => {
    const hasActiveAd = AdsManager.initialized && AdsManager.current.hasActiveAd;
    if (
      !this.isActive ||
      this.appPaused ||
      hasActiveAd ||
      this.settingsOpen
    ) {
      this.timer.pause();
      return;
    }
    this.timer.resume();
  };

  private handlePageHide = () => this.destroy();

  override onExit(): void {
    if (this.isActive) {
      this.timer.pause();
      this.saveCurrentAttempt();
    }
    this.board?.pause();
    super.onExit();
  }

  protected override onDestroy(): void {
    super.onDestroy();
    if (this.isActive) this.saveCurrentAttempt();
    this.markReady();
    window.removeEventListener("pagehide", this.handlePageHide);
    eventsManager.off(AdsEventDefinitions.AdStarted, this.syncTimerState);
    eventsManager.off(AdsEventDefinitions.AdFinished, this.syncTimerState);
    eventsManager.off(
      eventDefinitions.PuzzleSettingsVisibilityChanged,
      this.handlePuzzleSettingsVisibilityChanged,
    );
    eventsManager.off(eventDefinitions.GamePaused, this.handleGamePaused);
    eventsManager.off(eventDefinitions.GameResumed, this.handleGameResumed);
    this.timer.removeEventListener("change", this.handleTimerChange);
    this.timer.destroy();
    this.hud?.destroy();
    this.debugStateListeners.clear();
    this.board?.destroy();
    this.controls?.destroy();
    this.layout.destroy();
    this.targetHint?.destroy();
    this.completionModal?.destroy();
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
  }
}
