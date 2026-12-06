import { appConfig, resolveAssetPath } from "./config/appConfig";
import { Capacitor, SystemBars, SystemBarsStyle } from "@capacitor/core";
import {
  AdsEventDefinitions,
  AdsManager,
  BannerAdController,
  InterstitialAdController,
  RewardedAdController,
  NetworkStatusManager,
  SystemBarsManager,
  eventsManager,
  type AdsAdapter,
  type SystemBarStyle,
} from "@pumzow/game-engine";
import { sceneRegistry } from "./navigation/sceneRegistry";
import { platformSession } from "./services/platformSession";
import { SceneManager } from "./systems/sceneManager";
import { GameAudioController, huzzleSoundGraph } from "./systems/gameAudioController";
import { HuzzleAudioBackend } from "./systems/huzzleAudioBackend";
import { soundManager } from "./systems/soundManager";
import { themeManager } from "./systems/themeManager";
import type { Scene } from "./types/sceneTypes";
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
  private readonly sceneManager: SceneManager;
  private readonly debugPanel: DebugPanel | null;
  private readonly gameAudioController: GameAudioController;
  private readonly audioBackend: HuzzleAudioBackend;
  private started = false;

  constructor(private readonly root: HTMLElement) {
    this.audioBackend = new HuzzleAudioBackend(huzzleSoundGraph, resolveAssetPath);
    this.gameAudioController = new GameAudioController({
      backend: this.audioBackend,
    });
    this.debugPanel = appConfig.debug.enabled
      ? new DebugPanel(this.audioBackend)
      : null;
    this.sceneManager = new SceneManager(
      root,
      sceneRegistry,
      this.handleSceneChanged
    );
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    if (!NetworkStatusManager.initialized) new NetworkStatusManager();
    levelModeStore.initialize();
    themeManager.initialize();
    void platformSession.restore();
    this.sceneManager.navigate("gameIntro");
    void this.initializeAds();
    requestAnimationFrame(() =>
      document.documentElement.classList.remove("app-booting")
    );
    window.addEventListener("pagehide", this.handlePageHide, { once: true });
  }

  destroy(): void {
    if (!this.started) return;
    this.started = false;
    window.removeEventListener("pagehide", this.handlePageHide);
    this.sceneManager.destroy();
    if (NetworkStatusManager.initialized) NetworkStatusManager.current.destroy();
    this.debugPanel?.destroy();
    this.gameAudioController.destroy();
    if (AdsManager.initialized) AdsManager.current.destroy();
    void this.adsAdapter?.destroy();
    this.adsAdapter = null;
    this.systemBarsManager.destroy();
    soundManager.destroy();
  }

  private handleSceneChanged = (scene: Scene): void => {
    this.debugPanel?.setScene(scene);
  };

  private handlePageHide = (): void => this.destroy();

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
