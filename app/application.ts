import { appConfig, resolveAssetPath } from "./config/appConfig";
import { SoundEngine } from "@soundtool/engine";
import { Capacitor, SystemBars, SystemBarsStyle } from "@capacitor/core";
import { Haptics } from "@capacitor/haptics";
import {
  AdsEventDefinitions,
  AdsManager,
  BannerAdController,
  InterstitialAdController,
  NetworkStatusManager,
  HapticController,
  RewardedAdController,
  ResizeManager,
  SceneEventDefinitions,
  SceneManager,
  SystemBarsManager,
  SoundManager,
  Utils,
  eventsManager,
  type EventDefinition,
  type EventListener,
  type AdsAdapter,
  type SceneLifecyclePayload,
  type SystemBarStyle,
  storageController,
  toMilliseconds,
} from "@pumzow/game-engine";
import { AppHeader, appHeaderMarkup } from "./components/common/appHeader";
import { platformSession } from "./services/platformSession";
import { initializeVisualEffects } from "./effects/ambientEffects";
import { InteractionEffects } from "./effects/interactionEffects";
import { prefersReducedMotion } from "./effects/reducedMotion";
import { animateSceneEntrance, animateSceneExit } from "./effects/sceneEffects";
import { huzzleSoundGraph } from "./config/soundGraph";
import { eventDefinitions } from "./events/gameEventDefinitions";
import { themeManager } from "./systems/themeManager";
import type {
  Scene,
} from "./types/sceneTypes";
import type { SoundChannel } from "./types/gameTypes";
import { DebugPanel } from "./debug/debugPanel";
import { levelModeStore } from "./services/levelModeStore";
import { sceneRegistry } from "./navigation/sceneRegistry";

export class Application {
  private adsAdapter: AdsAdapter | null = null;
  private readonly sceneRoot: HTMLElement;
  private readonly header: AppHeader;
  private readonly interactionEffects: InteractionEffects;
  private readonly cleanupVisualEffects: () => void;
  private readonly debugPanel: DebugPanel | null;
  private readonly soundEventListeners = new Map<EventDefinition, EventListener>();
  private started = false;
  private appActive = true;
  private windowFocused = true;

  constructor(private readonly root: HTMLElement) {
    this.initHapticsController();
    new SystemBarsManager({
      document: typeof document === "undefined" ? null : document,
      isNativePlatform: () => Capacitor.isNativePlatform(),
      setStyle: (style: SystemBarStyle) => SystemBars.setStyle({
        style: style === "light" ? SystemBarsStyle.Light : SystemBarsStyle.Dark,
      }),
    });
    this.initSoundManager();
    
    root.innerHTML = `${appHeaderMarkup()}<div class="scene-host"></div>`;
    this.sceneRoot = root.querySelector<HTMLElement>(".scene-host")!;
    this.header = new AppHeader(root);
    this.cleanupVisualEffects = initializeVisualEffects();
    this.interactionEffects = new InteractionEffects(root);
    this.debugPanel = appConfig.debug.enabled
      ? new DebugPanel()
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
    this.windowFocused = Capacitor.isNativePlatform() || document.hasFocus();
    this.appActive = true;
    document.addEventListener("visibilitychange", this.handleAppActivityChange);
    window.addEventListener("blur", this.handleWindowBlur);
    window.addEventListener("focus", this.handleWindowFocus);
    this.updateAppActivity();
    new ResizeManager();
    new NetworkStatusManager();
    levelModeStore.initialize();
    themeManager.initialize();
    platformSession.restore();
    SceneManager.current.loadScene("gameIntro");
    this.initAdsManager();
    requestAnimationFrame(() =>
      document.documentElement.classList.remove("app-booting")
    );
    window.addEventListener("pagehide", this.handlePageHide, { once: true });
  }

  async destroy(): Promise<void> {
    if (!this.started) return;
    this.started = false;
    window.removeEventListener("pagehide", this.handlePageHide);
    document.removeEventListener("visibilitychange", this.handleAppActivityChange);
    window.removeEventListener("blur", this.handleWindowBlur);
    window.removeEventListener("focus", this.handleWindowFocus);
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
      ResizeManager.current.destroy();
      delete this.root.dataset.scene;
      this.header.destroy();
      this.interactionEffects.destroy();
      this.cleanupVisualEffects();
      this.root.replaceChildren();
      NetworkStatusManager.current.destroy();
      HapticController.current?.destroy();
      this.debugPanel?.destroy();
      this.soundEventListeners.forEach((listener, event) => {
        eventsManager.off(event, listener);
      });
      this.soundEventListeners.clear();
      SoundEngine.destroy();
      if (AdsManager.initialized) AdsManager.current.destroy();
      this.adsAdapter?.destroy();
      this.adsAdapter = null;
      SystemBarsManager.current.destroy();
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
    animateSceneExit(payload.element).then(finishExit, finishExit);
  };

  private handlePageHide = (): void => {
    this.destroy().catch((error) => {
      console.error("[Application] Unable to destroy cleanly.", error);
    });
  };

  private handleAppActivityChange = (): void => {
    this.updateAppActivity();
  };

  private handleWindowBlur = (): void => {
    this.windowFocused = false;
    this.updateAppActivity();
  };

  private handleWindowFocus = (): void => {
    this.windowFocused = true;
    this.updateAppActivity();
  };

  private updateAppActivity(): void {
    const active = document.visibilityState === "visible" &&
      (Capacitor.isNativePlatform() || this.windowFocused);
    if (active === this.appActive) return;
    this.appActive = active;
    if (active) {
      SoundManager.current.resume().catch(() => undefined);
      eventsManager.emit(eventDefinitions.GameResumed);
      return;
    }
    SoundManager.current.pause().catch(() => undefined);
    eventsManager.emit(eventDefinitions.GamePaused);
  }

  private initHapticsController(): void {
    if (!Capacitor.isNativePlatform()) return;

    const initiallyEnabled = storageController.getBoolean(
      appConfig.haptics.storageKey,
    ) ?? appConfig.haptics.initiallyEnabled;
    const controller = new HapticController({
      vibrate: ({ duration }) =>
        Haptics.vibrate({ duration: toMilliseconds(duration) }),
    });
    controller.toggle(initiallyEnabled);
  }

  private initSoundManager(): void {
    const soundManager = new SoundManager<SoundChannel>({
      defaultChannel: "sfx",
      channels: ["soundtrack", "sfx"],
      busChannels: {
        soundtrack: "soundtrack",
        sfx: "sfx",
      },
    });

    soundManager.setChannelVolume(
      "soundtrack",
      this.storedAudioVolume(
        appConfig.soundtrack.volumeStorageKey,
        appConfig.soundtrack.initialVolume,
      ),
    );
    
    if (storageController.getBoolean(appConfig.soundtrack.mutedStorageKey))
      soundManager.setChannelVolume("soundtrack", 0);
    soundManager.setChannelVolume(
      "sfx",
      this.storedAudioVolume(appConfig.sfx.volumeStorageKey, appConfig.sfx.initialVolume),
    );
    
    if (storageController.getBoolean(appConfig.sfx.mutedStorageKey)) 
      soundManager.setChannelVolume("sfx", 0);

    SoundManager.current.registerKnownSoundSources(
      Object.values(huzzleSoundGraph.sounds).map(({ source }) => resolveAssetPath(source)),
    );
    new SoundEngine(huzzleSoundGraph, {
      backend: SoundManager.current,
      resolveSource: resolveAssetPath,
    });
    const soundEvents = [
      ...Object.values(eventDefinitions),
      AdsEventDefinitions.AdStarted,
      AdsEventDefinitions.AdFinished,
    ];
    soundEvents.forEach((event) => {
      const listener: EventListener = (payload) => {
        if (
          event === AdsEventDefinitions.AdFinished &&
          AdsManager.initialized &&
          AdsManager.current.hasActiveAd
        ) return;
        SoundEngine.emit(event.name, payload).catch((error: unknown) => {
          console.warn(`Could not play sounds for ${event.name}.`, error);
        });
      };
      this.soundEventListeners.set(event, listener);
      eventsManager.on(event, listener);
    });
    SoundEngine.preload().catch((error: unknown) => {
      console.warn("Could not preload one or more game sounds.", error);
    });
  }

  private async initAdsManager(): Promise<void> {
    try {
      if (!appConfig.ads.enabled || Capacitor.getPlatform() !== "android") {
        new AdsManager();
        return;
      }
      const { CapacitorAdsAdapter } = await import("./systems/ads/capacitorAdsAdapter");
      const adapter = new CapacitorAdsAdapter(appConfig.ads.android);
      const available = await adapter.initialize();
      if (!this.started) {
        await adapter.destroy();
        return;
      }
      if (!available) {
        new AdsManager();
        return;
      }
      this.adsAdapter = adapter;
      const manager = new AdsManager({
        controllers: {
          banner: new BannerAdController(adapter, {
            styleTarget: typeof document === "undefined" ? null : document.documentElement,
            heightProperty: "--ad-banner-height",
          }),
          interstitial: new InterstitialAdController(adapter),
          rewarded: new RewardedAdController(adapter),
        },
      });
      await manager.prepare();
    } catch (error) {
      console.error("[AdsManager] Unable to initialize ads.", error);
      if (!AdsManager.initialized && this.started) new AdsManager();
    } finally {
      if (this.started)
        eventsManager.emit(AdsEventDefinitions.InitializationFinished);
    }
  }

  private storedAudioVolume(storageKey: string, fallback: number): number {
    const stored = storageController.getNumber(storageKey);
    if (stored === null) return fallback;
    return Utils.Math.clamp(stored, 0, 1);
  }
}
