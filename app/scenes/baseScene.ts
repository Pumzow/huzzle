import * as Engine from "@pumzow/game-engine";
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
    Engine.eventsManager.on(
      Engine.AdsEventDefinitions.InitializationFinished,
      this.updateBannerVisibility,
    );
    Engine.eventsManager.on(
      Engine.NetworkEventDefinitions.StatusChanged,
      this.handleNetworkStatusChanged,
    );
    AppHeader.current?.setScene(this.config.sceneName);
    triggerBackgroundReaction("scene");
    this.updateBannerVisibility();
  }

  protected override onDestroy(): void {
    Engine.eventsManager.off(
      Engine.AdsEventDefinitions.InitializationFinished,
      this.updateBannerVisibility,
    );
    Engine.eventsManager.off(
      Engine.NetworkEventDefinitions.StatusChanged,
      this.handleNetworkStatusChanged,
    );
    super.onDestroy();
  }

  private handleNetworkStatusChanged = ({
    isOnline,
  }: Engine.Types.NetworkStatusChangedPayload): void => {
    if (!this.isActive) return;
    if (isOnline && Engine.AdsManager.initialized) {
      void Engine.AdsManager.current.prepare().then(
        this.updateBannerVisibility,
        this.updateBannerVisibility,
      );
      return;
    }
    this.updateBannerVisibility();
  };

  private updateBannerVisibility = (): void => {
    if (!this.isActive || !Engine.AdsManager.initialized) return;
    const online = Engine.NetworkStatusManager.initialized &&
      Engine.NetworkStatusManager.current.isOnline;
    void Engine.AdsManager.current.setBannerVisible(
      this.config.ads.showBanner && online,
    );
  };
}
