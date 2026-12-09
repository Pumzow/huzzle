import { SoundManager, storageController } from "@pumzow/game-engine";
import { appConfig } from "../config/appConfig";
import type { SoundChannel } from "../types/gameTypes";

const soundManager = new SoundManager<SoundChannel>({
  defaultChannel: "sfx",
  channels: {
    soundtrack: {
      initialVolume: appConfig.soundtrack.initialVolume,
      storageKey: appConfig.soundtrack.storageKey,
      volumeStorageKey: appConfig.soundtrack.volumeStorageKey,
    },
    sfx: {
      initialVolume: appConfig.sfx.initialVolume,
      storageKey: appConfig.sfx.storageKey,
      volumeStorageKey: appConfig.sfx.volumeStorageKey,
    },
  },
});

function initialMuted(storageKey: string, fallback: boolean): boolean {
  const stored = storageController.getValue(storageKey);
  if (stored === "true" || stored === "false") return stored === "true";
  return fallback;
}

soundManager.setMuted(
  "soundtrack",
  initialMuted(appConfig.soundtrack.storageKey, appConfig.soundtrack.initiallyMuted),
);
soundManager.setMuted(
  "sfx",
  initialMuted(appConfig.sfx.storageKey, appConfig.sfx.initiallyMuted),
);

export { soundManager };
