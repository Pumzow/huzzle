import { appConfig, resolveAssetPath } from "./config/appConfig";
import { Capacitor, SystemBars, SystemBarsStyle } from "@capacitor/core";
import { Haptics } from "@capacitor/haptics";
import {
  AdsEventDefinitions,
  AdsManager,
  BannerAdController,
  InterstitialAdController,
  RewardedAdController,
  NetworkStatusManager,
  HapticController,
  SceneEventDefinitions,
  SceneManager,
  ResizeManager,
  SystemBarsManager,
  eventsManager,
  storageController,
  toMilliseconds,
  type AdsAdapter,
  type SceneLifecyclePayload,
  type SystemBarStyle,
} from "@pumzow/game-engine";
import { AppHeader, appHeaderMarkup } from "./components/common/appHeader";
import { sceneRegistry } from "./navigation/sceneRegistry";
import { platformSession } from "./services/platformSession";
import { initializeVisualEffects } from "./effects/ambientEffects";
import { InteractionEffects } from "./effects/interactionEffects";
import { prefersReducedMotion } from "./effects/reducedMotion";
import { animateSceneEntrance, animateSceneExit } from "./effects/sceneEffects";
import { GameAudioController, huzzleSoundGraph } from "./systems/gameAudioController";
import { HuzzleAudioBackend } from "./systems/huzzleAudioBackend";
import { soundManager } from "./systems/soundManager";
import { themeManager } from "./systems/themeManager";
import type {
  Scene,
} from "./types/sceneTypes";
import { DebugPanel } from "./debug/debugPanel";
import { levelModeStore } from "./services/levelModeStore";

export class Application {
  private adsAdapter: AdsAdapter | null = null;
  private readonly systemBarsManager = new SystemBarsManager({
    document: typeof document === "undefined" ? null : document,
    isNativePlatform: () => Capacitor.isNativePlatform(),
    setStyle: (style: SystemBarStyle) => SystemBars.setStyle({
      style: style === "light" ? SystemBarsStyle.Light : SystemBarsStyle.Dark,
    }),
  });
  private readonly sceneRoot: HTMLElement;
  private resizeManager: ResizeManager | null = null;
  private readonly header: AppHeader;
  private readonly interactionEffects: InteractionEffects;
  private readonly cleanupVisualEffects: () => void;
  private readonly debugPanel: DebugPanel | null;
  private readonly gameAudioController: GameAudioController;
  private readonly audioBackend: HuzzleAudioBackend;
  private started = false;

  constructor(private readonly root: HTMLElement) {
    this.initializeHapticController();
    root.innerHTML = `${appHeaderMarkup()}<div class="scene-host"></div>`;
    this.sceneRoot = root.querySelector<HTMLElement>(".scene-host")!;
    this.header = new AppHeader(root, () => {
      void SceneManager.current.loadScene("mainMenu");
    });
    this.cleanupVisualEffects = initializeVisualEffects();
    this.interactionEffects = new InteractionEffects(root);
    this.audioBackend = new HuzzleAudioBackend(huzzleSoundGraph, resolveAssetPath);
    this.gameAudioController = new GameAudioController({
      backend: this.audioBackend,
    });
    this.debugPanel = appConfig.debug.enabled
      ? new DebugPanel(this.audioBackend)
      : null;
    eventsManager.on(
      SceneEventDefinitions.SceneEntered,
      this.handleSceneEntered,
    );
    eventsManager.on(
      SceneEventDefinitions.SceneExiting,
      this.handleSceneExiting,
    );
    new SceneManager(this.sceneRoot, sceneRegistry);
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    this.resizeManager = new ResizeManager();
    if (!NetworkStatusManager.initialized) new NetworkStatusManager();
    levelModeStore.initialize();
    themeManager.initialize();
    void platformSession.restore();
    void SceneManager.current.loadScene("gameIntro");
    void this.initializeAds();
    requestAnimationFrame(() =>
      document.documentElement.classList.remove("app-booting")
    );
    window.addEventListener("pagehide", this.handlePageHide, { once: true });
  }

  async destroy(): Promise<void> {
    if (!this.started) return;
    this.started = false;
    window.removeEventListener("pagehide", this.handlePageHide);
    eventsManager.off(
      SceneEventDefinitions.SceneEntered,
      this.handleSceneEntered,
    );
    eventsManager.off(
      SceneEventDefinitions.SceneExiting,
      this.handleSceneExiting,
    );
    try {
      await SceneManager.destroy();
    } finally {
      this.resizeManager?.destroy();
      this.resizeManager = null;
      delete this.root.dataset.scene;
      this.header.destroy();
      this.interactionEffects.destroy();
      this.cleanupVisualEffects();
      this.root.replaceChildren();
      if (NetworkStatusManager.initialized) NetworkStatusManager.current.destroy();
      HapticController.current?.destroy();
      this.debugPanel?.destroy();
      this.gameAudioController.destroy();
      if (AdsManager.initialized) AdsManager.current.destroy();
      void this.adsAdapter?.destroy();
      this.adsAdapter = null;
      this.systemBarsManager.destroy();
      soundManager.destroy();
    }
  }

  private handleSceneEntered = ({
    scene,
    element,
  }: SceneLifecyclePayload): void => {
    this.debugPanel?.setScene(scene as Scene);
    animateSceneEntrance(element);
  };

  private handleSceneExiting = ({
    ...payload
  }: SceneLifecyclePayload): void => {
    const finishExit = () =>
      eventsManager.emit(SceneEventDefinitions.SceneExit, payload);
    if (prefersReducedMotion()) {
      finishExit();
      return;
    }
    void animateSceneExit(payload.element).then(finishExit, finishExit);
  };

  private handlePageHide = (): void => {
    void this.destroy().catch((error) => {
      console.error("[Application] Unable to destroy cleanly.", error);
    });
  };

  private initializeHapticController(): void {
    if (!Capacitor.isNativePlatform()) return;
    const storedPreference = storageController.getValue(appConfig.haptics.storageKey);
    const initiallyEnabled = storedPreference === "true" || storedPreference === "false"
      ? storedPreference === "true"
      : appConfig.haptics.initiallyEnabled;

    const controller = new HapticController({
      vibrate: ({ duration }) =>
        Haptics.vibrate({ duration: toMilliseconds(duration) }),
    });
    controller.toggle(initiallyEnabled);
  }

  private async initializeAds(): Promise<void> {
    try {
      if (!appConfig.ads.enabled || Capacitor.getPlatform() !== "android") {
        new AdsManager();
        return;
      }
      const { CapacitorAdsAdapter } = await import("./systems/ads/capacitorAdsAdapter");
      const adapter = new CapacitorAdsAdapter(appConfig.ads.android);
      const available = await adapter.initialize();
      if (!this.started) { await adapter.destroy(); return; }
      if (!available) {
        new AdsManager();
        return;
      }
      this.adsAdapter = adapter;
      const manager = new AdsManager({
        controllers: {
          banner: new BannerAdController(
            adapter,
            {
              styleTarget: typeof document === "undefined" ? null : document.documentElement,
              heightProperty: "--ad-banner-height",
            },
          ),
          interstitial: new InterstitialAdController(adapter),
          rewarded: new RewardedAdController(adapter),
        },
      });
      await manager.prepare();
    } catch (error) {
      console.error("[AdsManager] Unable to initialize ads.", error);
      if (!AdsManager.initialized && this.started)
        new AdsManager();
    } finally {
      if (this.started) {
        eventsManager.emit(AdsEventDefinitions.InitializationFinished);
      }
    }
  }

}
