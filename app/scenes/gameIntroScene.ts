import { gsap } from "gsap";
import { AdsEventDefinitions, eventsManager, wait } from "@pumzow/game-engine";
import { brandMarkup } from "../components/common/brand";
import { gameIntroSceneConfig } from "../config/scenes/gameIntroSceneConfig";
import type { SceneNavigator } from "../types/sceneTypes";
import { prefersReducedMotion } from "../effects/reducedMotion";
import { createSceneMotion } from "../effects/sceneEffects";
import { deviceCapabilities } from "../utils/deviceCapabilities";
import { eventDefinitions } from "../events/gameEventDefinitions";
import { BaseScene } from "./baseScene";

export class GameIntroScene extends BaseScene {
  private completed = false;
  private interactiveReady = false;
  private destroyed = false;
  private resolveAdsInitializationFinished: () => void = () => undefined;
  private readonly adsInitializationFinished = new Promise<void>((resolve) => {
    this.resolveAdsInitializationFinished = resolve;
  });
  private readonly continueButton: HTMLButtonElement;
  private readonly promptElement: HTMLElement;
  private readonly motion: ReturnType<typeof createSceneMotion>;
  private loadingTween: gsap.core.Tween | null = null;

  constructor(
    root: HTMLElement,
    navigator: SceneNavigator,
  ) {
    super(root, navigator, gameIntroSceneConfig);
    const usesTouch = deviceCapabilities.isTouchDevice();
    const prompt = usesTouch ? gameIntroSceneConfig.touchPrompt : gameIntroSceneConfig.pointerPrompt;
    root.innerHTML = `<main class="scene-shell intro-scene" aria-label="Huzzle introduction">
      <i class="intro-figure" aria-hidden="true"></i>
      <button class="intro-continue" type="button" aria-label="${gameIntroSceneConfig.loadingPrompt}" aria-busy="true" disabled>
        <span class="intro-center">
          ${brandMarkup("intro-brand", "span")}
          <span class="intro-tagline">Swap · connect · complete</span>
          <span class="intro-prompt" data-intro-prompt aria-live="polite"><i class="intro-loader" aria-hidden="true"></i>${gameIntroSceneConfig.loadingPrompt}</span>
        </span>
      </button>
      <a class="image-credit" href="https://www.pexels.com" target="_blank" rel="noreferrer">Images provided by Pexels</a>
    </main>`;
    const continueButton = root.querySelector<HTMLButtonElement>(".intro-continue");
    if (!continueButton) throw new Error("Missing intro continue button.");
    this.continueButton = continueButton;
    const promptElement = root.querySelector<HTMLElement>("[data-intro-prompt]");
    if (!promptElement) throw new Error("Missing intro prompt.");
    this.promptElement = promptElement;
    this.motion = createSceneMotion(root, "intro");
    const loader = root.querySelector<HTMLElement>(".intro-loader");
    if (loader && !prefersReducedMotion()) {
      this.loadingTween = gsap.to(loader, {
        duration: 0.8,
        ease: "none",
        repeat: -1,
        rotation: 360,
      });
    }
    this.continueButton.addEventListener("click", this.finish);
    document.addEventListener("keydown", this.handleKeyDown);
    eventsManager.on(
      AdsEventDefinitions.InitializationFinished,
      this.handleAdsInitializationFinished,
    );
    void this.prepare(prompt);
  }

  private handleAdsInitializationFinished = () => {
    this.resolveAdsInitializationFinished();
  };

  private async prepare(prompt: string): Promise<void> {
    await Promise.all([
      Promise.race([
        this.adsInitializationFinished,
        wait(gameIntroSceneConfig.maximumAdsWait),
      ]),
      wait(gameIntroSceneConfig.minimumLoading),
    ]);
    if (this.destroyed) return;
    this.loadingTween?.kill();
    this.loadingTween = null;
    this.promptElement.textContent = prompt;
    this.continueButton.disabled = false;
    this.continueButton.setAttribute("aria-busy", "false");
    this.continueButton.setAttribute("aria-label", prompt);
    this.interactiveReady = true;
    this.continueButton.focus({ preventScroll: true });
  }

  private handleKeyDown = (event: KeyboardEvent) => {
    if (!this.interactiveReady) return;
    if (event.repeat || ["Alt", "Control", "Meta", "Shift"].includes(event.key)) return;
    event.preventDefault();
    this.finish();
  };

  private finish = () => {
    if (!this.interactiveReady || this.completed) return;
    this.completed = true;
    eventsManager.emit(eventDefinitions.GameEntered, { source: "intro" });
    this.navigator.navigate("mainMenu");
  };

  protected override onDestroy(): void {
    this.destroyed = true;
    this.loadingTween?.kill();
    this.motion.revert();
    this.continueButton.removeEventListener("click", this.finish);
    document.removeEventListener("keydown", this.handleKeyDown);
    eventsManager.off(
      AdsEventDefinitions.InitializationFinished,
      this.handleAdsInitializationFinished,
    );
    this.root.replaceChildren();
  }
}
