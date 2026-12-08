import type * as Engine from "@pumzow/game-engine";
import type { SceneRoute } from "./sceneTypes";

export type SceneConfiguration = Engine.Types.SceneConfiguration<SceneRoute> & {
  ads: {
    showBanner: boolean;
  };
};
