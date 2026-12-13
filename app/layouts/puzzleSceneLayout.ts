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
import type { Size } from "@pumzow/game-engine";
import { eventDefinitions } from "../events/gameEventDefinitions";
import type { GridSize, TileShapeTypes } from "../types/gameTypes";
import type { PuzzleSceneConfig } from "../types/puzzleSceneTypes";
import { deviceCapabilities } from "../utils/deviceCapabilities";
import { requiredElement } from "../utils/dom";

export type PuzzleColumnLayout = {
  columnWidth: number;
  boardWidth: number;
};

export function calculatePuzzleColumnLayout({
  width,
  height,
  actionsHeight,
  toolbarHeight,
  aspect,
  landscape,
  sidebarWidth,
  sidebarGap,
}: Size & {
  actionsHeight: number;
  toolbarHeight: number;
  aspect: number;
  landscape: boolean;
  sidebarWidth: number;
  sidebarGap: number;
}): PuzzleColumnLayout {
  if (width <= 0 || height <= 0 || aspect <= 0)
    return { columnWidth: 0, boardWidth: 0 };

  if (landscape) {
    const sidePanelsWidth = sidebarWidth * 2 + sidebarGap * 2;
    const boardWidth = Math.max(
      0,
      Math.min(width - sidePanelsWidth, height * aspect),
    );
    return {
      columnWidth: Math.min(width, boardWidth + sidePanelsWidth),
      boardWidth,
    };
  }

  const availableHeight = Math.max(0, height - actionsHeight - toolbarHeight);
  const boardWidth = Math.max(0, Math.min(width, availableHeight * aspect));
  return { columnWidth: boardWidth, boardWidth };
}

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
  readonly ready: Promise<void>;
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
  private resolveReady: () => void = () => undefined;
  private readyResolved = false;

  constructor(
    private readonly root: HTMLElement,
    private readonly config: PuzzleSceneConfig,
    currentLevelId: number | undefined,
    tileShape: TileShapeTypes,
    gridSize: GridSize,
  ) {
    this.ready = new Promise((resolve) => {
      this.resolveReady = resolve;
    });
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
    this.resizeObserver.observe(this.actions);
    if (this.toolbar) this.resizeObserver.observe(this.toolbar);
    this.updateBoardLayout(tileShape, gridSize);
    this.layoutPuzzleColumn();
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
    this.layoutPuzzleColumn();
    this.schedulePuzzleLayout();
  }

  resize(): void {
    this.layoutPuzzleColumn();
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
    this.resolveLayoutReady();
    this.resizeObserver.disconnect();
    if (this.layoutFrame !== null) cancelAnimationFrame(this.layoutFrame);
    this.settingsButton?.removeEventListener("click", this.openSettings);
    this.settingsCloseButton?.removeEventListener("click", this.closeSettings);
    this.settingsDialog?.removeEventListener("click", this.closeFromBackdrop);
    this.settingsDialog?.removeEventListener("close", this.handleSettingsClosed);
  }

  private readonly layoutPuzzleColumn = (): void => {
    const workspaceStyle = getComputedStyle(this.workspace);
    const paddingLeft = Number.parseFloat(workspaceStyle.paddingLeft) || 0;
    const paddingRight = Number.parseFloat(workspaceStyle.paddingRight) || 0;
    const paddingTop = Number.parseFloat(workspaceStyle.paddingTop) || 0;
    const paddingBottom = Number.parseFloat(workspaceStyle.paddingBottom) || 0;
    const workspaceWidth = this.workspace.clientWidth - paddingLeft - paddingRight;
    const workspaceHeight = this.workspace.clientHeight - paddingTop - paddingBottom;
    if (workspaceWidth <= 0 || workspaceHeight <= 0) return;

    const style = getComputedStyle(this.actions);
    const actionsHeight =
      this.actions.offsetHeight +
      (Number.parseFloat(style.marginTop) || 0) +
      (Number.parseFloat(style.marginBottom) || 0);
    const landscape = window.matchMedia(
      "(orientation: landscape) and (min-width: 560px)",
    ).matches;
    const sidebarWidth = Math.max(
      176,
      Math.min(320, workspaceWidth * 0.24),
    );
    const sidebarGap = Math.max(12, Math.min(32, workspaceWidth * 0.02));
    const { columnWidth, boardWidth } = calculatePuzzleColumnLayout({
      width: workspaceWidth,
      height: workspaceHeight,
      actionsHeight,
      toolbarHeight: landscape ? 0 : this.toolbar?.offsetHeight ?? 0,
      aspect: boardAspectFor(this.tileShape, this.gridSize),
      landscape,
      sidebarWidth,
      sidebarGap,
    });
    if (columnWidth <= 0 || boardWidth <= 0) return;

    const nextWidth = `${columnWidth}px`;
    if (this.puzzleColumn.style.width !== nextWidth) {
      this.puzzleColumn.style.width = nextWidth;
    }
    if (landscape) {
      this.puzzleColumn.style.setProperty(
        "--puzzle-sidebar-width",
        `${sidebarWidth}px`,
      );
      this.puzzleColumn.style.setProperty(
        "--puzzle-sidebar-gap",
        `${sidebarGap}px`,
      );
      this.puzzleColumn.style.setProperty(
        "--puzzle-board-width",
        `${boardWidth}px`,
      );
    } else {
      this.puzzleColumn.style.removeProperty("--puzzle-sidebar-width");
      this.puzzleColumn.style.removeProperty("--puzzle-sidebar-gap");
      this.puzzleColumn.style.removeProperty("--puzzle-board-width");
    }
    if (this.canvasWrap) {
      const boardWidthStyle = landscape ? `${boardWidth}px` : "";
      if (this.canvasWrap.style.width !== boardWidthStyle)
        this.canvasWrap.style.width = boardWidthStyle;
    }
    if (!this.canvasHost) {
      this.resolveLayoutReady();
      return;
    }
    const hostBounds = this.canvasHost.getBoundingClientRect();
    if (hostBounds.width > 0 && hostBounds.height > 0)
      this.resolveLayoutReady();
  };

  private resolveLayoutReady(): void {
    if (this.readyResolved) return;
    this.readyResolved = true;
    this.resolveReady();
  }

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
