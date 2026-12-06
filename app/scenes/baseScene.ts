import {
  AdsEventDefinitions,
  AdsManager,
  NetworkEventDefinitions,
  NetworkStatusManager,
  eventsManager,
  type NetworkStatusChangedPayload,
} from "@pumzow/game-engine";
import type { SceneConfiguration } from "../types/sceneConfigTypes";
import type { Scene, SceneNavigator } from "../types/sceneTypes";

export abstract class BaseScene implements Scene {
  protected readonly root: HTMLElement;
  protected readonly navigator: SceneNavigator;

  private readonly showBanner: boolean;
  private baseDestroyed = false;

  protected constructor(
    root: HTMLElement,
    navigator: SceneNavigator,
    sceneConfig: SceneConfiguration,
  ) {
    this.root = root;
    this.navigator = navigator;
    this.showBanner = sceneConfig.ads.showBanner;

    eventsManager.on(
      AdsEventDefinitions.InitializationFinished,
      this.updateBannerVisibility,
    );
    eventsManager.on(
      NetworkEventDefinitions.StatusChanged,
      this.handleNetworkStatusChanged,
    );
    this.updateBannerVisibility();
  }

  destroy(): void {
    if (this.baseDestroyed) return;
    this.baseDestroyed = true;
    eventsManager.off(
      AdsEventDefinitions.InitializationFinished,
      this.updateBannerVisibility,
    );
    eventsManager.off(
      NetworkEventDefinitions.StatusChanged,
      this.handleNetworkStatusChanged,
    );
    this.onDestroy();
  }

  protected abstract onDestroy(): void;

  private handleNetworkStatusChanged = ({
    isOnline,
  }: NetworkStatusChangedPayload): void => {
    if (isOnline && AdsManager.initialized) {
      void AdsManager.current.prepare().then(
        this.updateBannerVisibility,
        this.updateBannerVisibility,
      );
      return;
    }
    this.updateBannerVisibility();
  };

  private updateBannerVisibility = (): void => {
    if (this.baseDestroyed || !AdsManager.initialized) return;
    const online = NetworkStatusManager.initialized &&
      NetworkStatusManager.current.isOnline;
    void AdsManager.current.setBannerVisible(this.showBanner && online);
  };
}
