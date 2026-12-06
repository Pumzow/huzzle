import { completionModalMarkup } from "../components/puzzle/completionModal";
import { puzzleControlsMarkup } from "../components/puzzle/puzzleControls";
import { puzzleHUDMarkup } from "../components/puzzle/puzzleHUD";
import {
  targetHintButtonMarkup,
  targetHintOverlayMarkup,
} from "../components/puzzle/targetHint";
import {
  closeAnimatedDialog,
  showAnimatedDialog,
} from "../effects/dialogEffects";
import { eventsManager } from "@pumzow/game-engine";
import { eventDefinitions } from "../events/gameEventDefinitions";
import type { GridSize, TileShapeTypes } from "../types/gameTypes";
import type { PuzzleSceneConfig } from "../types/puzzleSceneTypes";
import { deviceCapabilities } from "../utils/deviceCapabilities";
import { requiredElement } from "../utils/dom";

export function boardAspectFor(
  tileShape: TileShapeTypes,
  gridSize: GridSize,
): number {
  if (tileShape === "card") return 3 / 4;
  const staggeredSpan = 0.75 * gridSize + 0.25;
  const hexSpan = (Math.sqrt(3) / 2) * (gridSize + 0.5);
  if (tileShape === "hexagon") return staggeredSpan / hexSpan;
  if (tileShape === "verticalHexagon") return hexSpan / staggeredSpan;
  return 1;
}

export function puzzleLevelLabel(levelId: number | undefined): string {
  return levelId === undefined ? "Level …" : `Level ${levelId + 1}`;
}

export class PuzzleSceneLayout {
  readonly canvasHost: HTMLDivElement | null;
  readonly canvasWrap: HTMLElement | null;
  private readonly workspace: HTMLElement;
  private readonly puzzleColumn: HTMLElement;
  private readonly toolbar: HTMLElement | null;
  private readonly actions: HTMLElement;
  private readonly settingsDialog: HTMLDialogElement | null;
  private readonly settingsButton: HTMLButtonElement | null;
  private readonly settingsCloseButton: HTMLButtonElement | null;
  private readonly resizeObserver: ResizeObserver;
  private layoutFrame: number | null = null;
  private readonly levelLabel: HTMLElement;
  private tileShape: TileShapeTypes;
  private gridSize: GridSize;

  constructor(
    private readonly root: HTMLElement,
    private readonly config: PuzzleSceneConfig,
    currentLevelId: number | undefined,
    tileShape: TileShapeTypes,
    gridSize: GridSize,
  ) {
    this.tileShape = tileShape;
    this.gridSize = gridSize;
    root.innerHTML = this.markup(currentLevelId);
    this.levelLabel = requiredElement(root, "[data-level-label]");
    this.workspace = requiredElement(root, ".workspace");
    this.puzzleColumn = requiredElement(root, ".puzzle-column");
    this.toolbar = root.querySelector(".game-toolbar");
    this.actions = requiredElement(root, ".board-actions");
    this.canvasHost = deviceCapabilities.isVisible(config.components.board)
      ? requiredElement<HTMLDivElement>(root, ".canvas-host")
      : null;
    this.canvasWrap = deviceCapabilities.isVisible(config.components.board)
      ? requiredElement<HTMLElement>(root, ".canvas-wrap")
      : null;
    this.settingsDialog = root.querySelector(".puzzle-settings-dialog");
    this.settingsButton = root.querySelector("[data-settings-open]");
    this.settingsCloseButton = root.querySelector("[data-settings-close]");
    this.settingsButton?.addEventListener("click", this.openSettings);
    this.settingsCloseButton?.addEventListener("click", this.closeSettings);
    this.settingsDialog?.addEventListener("click", this.closeFromBackdrop);
    this.settingsDialog?.addEventListener("close", this.handleSettingsClosed);
    this.resizeObserver = new ResizeObserver(this.schedulePuzzleLayout);
    this.resizeObserver.observe(this.workspace);
    this.updateBoardLayout(tileShape, gridSize);
    this.schedulePuzzleLayout();
  }

  updateBoardLayout(tileShape: TileShapeTypes, gridSize: GridSize): void {
    this.tileShape = tileShape;
    this.gridSize = gridSize;
    if (this.canvasWrap) {
      this.canvasWrap.dataset.tileShape = tileShape;
      this.canvasWrap.style.setProperty(
        "--board-aspect",
        String(boardAspectFor(tileShape, gridSize)),
      );
    }
    this.puzzleColumn.dataset.tileShape = tileShape;
    this.schedulePuzzleLayout();
  }

  renderLevelLabel(levelId: number): void {
    this.levelLabel.textContent = puzzleLevelLabel(levelId);
  }

  renderOfflineLevelLabel(levelIndex: number): void {
    this.levelLabel.textContent = puzzleLevelLabel(levelIndex);
  }

  closeSettingsPanel(): void {
    this.closeSettings();
  }

  destroy(): void {
    this.resizeObserver.disconnect();
    if (this.layoutFrame !== null) cancelAnimationFrame(this.layoutFrame);
    this.settingsButton?.removeEventListener("click", this.openSettings);
    this.settingsCloseButton?.removeEventListener("click", this.closeSettings);
    this.settingsDialog?.removeEventListener("click", this.closeFromBackdrop);
    this.settingsDialog?.removeEventListener("close", this.handleSettingsClosed);
  }

  private readonly layoutPuzzleColumn = (): void => {
    const style = getComputedStyle(this.actions);
    const actionsHeight =
      this.actions.offsetHeight +
      Number.parseFloat(style.marginTop) +
      Number.parseFloat(style.marginBottom);
    const boardHeight = Math.max(
      0,
      this.workspace.clientHeight -
        actionsHeight -
        (this.toolbar?.offsetHeight ?? 0),
    );
    const desiredWidth = Math.floor(
      boardHeight * boardAspectFor(this.tileShape, this.gridSize),
    );
    const width = Math.min(
      this.workspace.clientWidth,
      desiredWidth,
    );
    const nextWidth = `${width}px`;
    if (this.puzzleColumn.style.width !== nextWidth) {
      this.puzzleColumn.style.width = nextWidth;
    }
  };

  private readonly schedulePuzzleLayout = (): void => {
    if (this.layoutFrame !== null) return;
    this.layoutFrame = requestAnimationFrame(() => {
      this.layoutFrame = null;
      this.layoutPuzzleColumn();
    });
  };

  private readonly openSettings = (): void => {
    if (!this.settingsDialog || this.settingsDialog.open) return;
    showAnimatedDialog(this.settingsDialog);
    eventsManager.emit(eventDefinitions.PuzzleSettingsVisibilityChanged, {
      isOpen: true,
    });
  };

  private readonly closeSettings = (): void => {
    if (this.settingsDialog) closeAnimatedDialog(this.settingsDialog);
  };

  private readonly closeFromBackdrop = (event: MouseEvent): void => {
    if (event.target === this.settingsDialog) this.closeSettings();
  };

  private readonly handleSettingsClosed = (): void => {
    eventsManager.emit(eventDefinitions.PuzzleSettingsVisibilityChanged, {
      isOpen: false,
    });
  };

  private markup(currentLevelId: number | undefined): string {
    const components = this.config.components;
    const boardEnabled = deviceCapabilities.isVisible(components.board);
    const hud = deviceCapabilities.isVisible(components.hud) ? puzzleHUDMarkup(components.hud) : "";
    const completion = deviceCapabilities.isVisible(components.completionModal)
      ? completionModalMarkup(components.completionModal)
      : "";
    const hintEnabled =
      boardEnabled && deviceCapabilities.isVisible(components.targetHint);
    const hintButton = hintEnabled ? targetHintButtonMarkup() : "";
    const hintOverlay = hintEnabled ? targetHintOverlayMarkup() : "";
    const board = boardEnabled
      ? `<div class="canvas-wrap"><div class="canvas-host"></div>${hintOverlay}${completion}</div>`
      : "";
    const controls = deviceCapabilities.isVisible(components.controls)
      ? puzzleControlsMarkup({
          ...components.controls,
          enabledShapes: this.config.enabledShapes,
        })
      : "";
    const settingsButton = controls
      ? `<button class="puzzle-settings-button" type="button" data-settings-open aria-haspopup="dialog">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.6v-.2h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z"/></svg>
          <strong>Settings</strong>
        </button>`
      : "";
    const settingsDialog = controls
      ? `<dialog class="puzzle-settings-dialog" aria-labelledby="puzzle-settings-title">
          <section class="puzzle-settings-card">
            <header><div><p>Custom puzzle</p><h2 id="puzzle-settings-title">Puzzle settings</h2></div><button type="button" data-settings-close aria-label="Close puzzle settings">×</button></header>
            <div class="puzzle-settings-controls">${controls}</div>
          </section>
        </dialog>`
      : "";
    const levelLabel = this.config.levels
      ? puzzleLevelLabel(currentLevelId)
      : "Custom level";

    return `<main class="shell puzzle-shell">
      <section class="workspace" aria-label="Picture puzzle workspace">
        <div class="puzzle-column"><div class="board-actions"><p class="level-label" data-level-label>${levelLabel}</p><div class="board-action-buttons">${hintButton}${settingsButton}</div></div><div class="game-card">${hud}${board}</div></div>
      </section>
      ${settingsDialog}
    </main>`;
  }
}
