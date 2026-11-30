import { SoundManager } from "@pumzow/game-engine";
import { appConfig } from "../config/appConfig";
import { storage } from "../services/storage";
import type { SoundChannel } from "../types/gameTypes";

export const soundManager = new SoundManager<SoundChannel>({
  defaultChannel: "sfx",
  channels: {
    soundtrack: {
      initiallyMuted: appConfig.soundtrack.initiallyMuted,
      initialVolume: appConfig.soundtrack.initialVolume,
      storageKey: appConfig.soundtrack.storageKey,
      volumeStorageKey: appConfig.soundtrack.volumeStorageKey,
    },
    sfx: {
      initiallyMuted: appConfig.sfx.initiallyMuted,
      initialVolume: appConfig.sfx.initialVolume,
      storageKey: appConfig.sfx.storageKey,
      volumeStorageKey: appConfig.sfx.volumeStorageKey,
    },
  },
  storage: storage.local,
});
