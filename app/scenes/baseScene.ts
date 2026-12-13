import * as Engine from "@pumzow/game-engine";
import {
  AdsEventDefinitions,
  AdsManager,
  NetworkEventDefinitions,
  NetworkStatusManager,
  eventsManager,
} from "@pumzow/game-engine";
import type { SceneConfiguration } from "../types/sceneConfigTypes";
import { AppHeader } from "../components/common/appHeader";
import { triggerBackgroundReaction } from "../effects/ambientEffects";
import type { SceneRoute } from "../types/sceneTypes";

export abstract class BaseScene<
  Config extends SceneConfiguration = SceneConfiguration,
> extends Engine.Prefabs.BaseScene<SceneRoute, Config> {
  override onEnter(): void {
    if (this.isActive) return;
    super.onEnter();
    if (!this.isActive) return;
    eventsManager.on(
      AdsEventDefinitions.InitializationFinished,
      this.updateBannerVisibility,
    );
    eventsManager.on(
      NetworkEventDefinitions.StatusChanged,
      this.handleNetworkStatusChanged,
    );
    AppHeader.current?.setScene(this.config.sceneName);
    triggerBackgroundReaction("scene");
    this.updateBannerVisibility();
  }

  protected override onDestroy(): void {
    eventsManager.off(
      AdsEventDefinitions.InitializationFinished,
      this.updateBannerVisibility,
    );
    eventsManager.off(
      NetworkEventDefinitions.StatusChanged,
      this.handleNetworkStatusChanged,
    );
    super.onDestroy();
  }

  private handleNetworkStatusChanged = ({
    isOnline,
  }: Engine.Types.NetworkStatusChangedPayload): void => {
    if (!this.isActive) return;
    if (isOnline && AdsManager.initialized) {
      AdsManager.current.prepare().then(
        this.updateBannerVisibility,
        this.updateBannerVisibility,
      );
      return;
    }
    this.updateBannerVisibility();
  };

  private updateBannerVisibility = (): void => {
    if (!this.isActive || !AdsManager.initialized) return;
    const online = NetworkStatusManager.initialized &&
      NetworkStatusManager.current.isOnline;
    AdsManager.current.setBannerVisible(
      this.config.ads.showBanner && online,
    );
  };
}
