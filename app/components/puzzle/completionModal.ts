import { eventsManager } from "@pumzow/game-engine";
import { triggerBackgroundReaction } from "../../effects/ambientEffects";
import { gameConfig } from "../../config/gameConfig";
import { CompletionSequence } from "../../effects/completion/completionSequence";
import { requiredElement } from "../../utils/dom";
import { eventDefinitions } from "../../events/gameEventDefinitions";

type CompletionModalConfig = {
  allowNextLevel: boolean;
  allowShuffle: boolean;
};

type CompletionModalActions = {
  onNextLevel?: () => void;
  onShuffle?: () => void;
  onStarShown?: (starNumber: number) => void;
};

export function completionModalMarkup(config: CompletionModalConfig): string {
  const nextLevelButton = config.allowNextLevel
    ? '<button class="completion-action-button next-level-button" type="button"><span>Next puzzle</span><b aria-hidden="true">→</b></button>'
    : "";
  const shuffleButton = config.allowShuffle
    ? '<button class="completion-action-button shuffle-puzzle-button" type="button"><span>Shuffle again</span><b aria-hidden="true">↻</b></button>'
    : "";
  return `<dialog class="completion-dialog" aria-label="Puzzle complete"><div class="win-card" hidden><div class="win-burst" aria-hidden="true">${"<i></i>".repeat(
    8,
  )}</div><div class="win-result" role="status"><div class="win-stars"></div><strong data-win-message></strong><p class="win-points" data-win-points hidden><span data-win-points-value></span><i class="win-points-ring" aria-hidden="true"></i></p></div>${nextLevelButton}${shuffleButton}</div></dialog>`;
}

export class CompletionModal {
  private readonly dialog: HTMLDialogElement;
  private readonly card: HTMLElement;
  private readonly stars: HTMLElement;
  private readonly message: HTMLElement;
  private readonly points: HTMLElement;
  private readonly pointsValue: HTMLElement;
  private readonly nextLevelButton: HTMLButtonElement | null;
  private readonly shuffleButton: HTMLButtonElement | null;
  private readonly boardWrap: HTMLElement | null;
  private readonly sequence: CompletionSequence;
  private renderedStarsKey = "";
  private wasWon = false;
  private completionVisible = false;
  private inspectionPointerId: number | null = null;

  constructor(
    root: ParentNode,
    private readonly actions: CompletionModalActions,
  ) {
    this.dialog = requiredElement(root, ".completion-dialog");
    this.card = requiredElement(root, ".win-card");
    this.stars = requiredElement(root, ".win-stars");
    this.message = requiredElement(root, "[data-win-message]");
    this.points = requiredElement(root, "[data-win-points]");
    this.pointsValue = requiredElement(root, "[data-win-points-value]");
    this.nextLevelButton = root.querySelector(".next-level-button");
    this.shuffleButton = root.querySelector(".shuffle-puzzle-button");
    this.boardWrap = root.querySelector(".canvas-wrap");
    this.nextLevelButton?.addEventListener("click", this.loadNextLevel);
    this.shuffleButton?.addEventListener("click", this.shuffleAgain);
    this.dialog.addEventListener("pointerdown", this.handleInspectionStart, true);
    this.dialog.addEventListener("cancel", this.preventCancel);
    window.addEventListener("pointerup", this.handleInspectionEnd, true);
    window.addEventListener("pointercancel", this.handleInspectionEnd, true);
    window.addEventListener("blur", this.restoreCompletionCard);
    this.sequence = new CompletionSequence(
      {
        card: this.card,
        stars: this.stars,
        message: this.message,
        points: this.points,
        pointsValue: this.pointsValue,
        pointsRing: requiredElement(root, ".win-points-ring"),
        boardWrap: this.boardWrap,
        canvasHost: root.querySelector(".canvas-host"),
        actionButtons: [this.nextLevelButton, this.shuffleButton].filter(
          (button): button is HTMLButtonElement => button !== null,
        ),
      },
      (starNumber) => this.actions.onStarShown?.(starNumber),
    );
  }

  update(
    won: boolean,
    earnedStars: number,
    startingStars: number,
    pointsAwarded = 0,
    isCheater = false,
  ): void {
    const completedNow = won && !this.wasWon;
    this.wasWon = won;
    this.completionVisible = won;
    if (!won) {
      this.inspectionPointerId = null;
      this.card.hidden = true;
      if (this.dialog.open) this.dialog.close();
      this.sequence.reset();
      return;
    }
    if (!this.dialog.open) this.dialog.showModal();
    this.card.hidden = this.inspectionPointerId !== null;

    this.stars.setAttribute(
      "aria-label",
      `${earnedStars} out of ${startingStars} stars`,
    );
    const starsKey = `${earnedStars}:${startingStars}`;
    if (starsKey !== this.renderedStarsKey) {
      this.renderedStarsKey = starsKey;
      this.stars.innerHTML = Array.from(
        { length: startingStars },
        (_, index) =>
          `<i class="${index < earnedStars ? "is-earned" : ""}">★</i>`,
      ).join("");
    }
    this.message.textContent =
      gameConfig.completion.messagesByStars[earnedStars]
      ?? gameConfig.completion.defaultMessage;
    this.points.hidden = !isCheater && pointsAwarded <= 0;
    this.pointsValue.textContent = isCheater
      ? "No points for cheaters"
      : pointsAwarded > 0
        ? `+${pointsAwarded} points`
        : "";

    if (completedNow) {
      triggerBackgroundReaction("completion");
      this.sequence.play(earnedStars, pointsAwarded, isCheater);
    }
  }

  private loadNextLevel = () => {
    eventsManager.emit(eventDefinitions.NextButton);
    this.actions.onNextLevel?.();
  };
  private shuffleAgain = () => this.actions.onShuffle?.();

  private readonly preventCancel = (event: Event): void => {
    event.preventDefault();
  };

  private readonly handleInspectionStart = (event: PointerEvent): void => {
    if (
      !this.completionVisible ||
      !event.isPrimary ||
      (event.pointerType === "mouse" && event.button !== 0) ||
      (event.target instanceof Node && this.card.contains(event.target))
    ) return;

    event.preventDefault();
    event.stopPropagation();
    this.inspectionPointerId = event.pointerId;
    this.dialog.setAttribute("data-inspecting", "");
    this.card.hidden = true;
  };

  private readonly handleInspectionEnd = (event: PointerEvent): void => {
    if (this.inspectionPointerId !== event.pointerId) return;
    this.restoreCompletionCard();
  };

  private readonly restoreCompletionCard = (): void => {
    this.inspectionPointerId = null;
    this.dialog.removeAttribute("data-inspecting");
    this.card.hidden = !this.completionVisible;
  };

  destroy(): void {
    this.completionVisible = false;
    this.restoreCompletionCard();
    this.sequence.destroy();
    if (this.dialog.open) this.dialog.close();
    this.nextLevelButton?.removeEventListener("click", this.loadNextLevel);
    this.shuffleButton?.removeEventListener("click", this.shuffleAgain);
    this.dialog.removeEventListener("pointerdown", this.handleInspectionStart, true);
    this.dialog.removeEventListener("cancel", this.preventCancel);
    window.removeEventListener("pointerup", this.handleInspectionEnd, true);
    window.removeEventListener("pointercancel", this.handleInspectionEnd, true);
    window.removeEventListener("blur", this.restoreCompletionCard);
  }
}
