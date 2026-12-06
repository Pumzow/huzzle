import { Theme } from "../types/gameTypes";

type ThemePreference = Theme | "system";

const googleTestAds = {
  bannerId: "ca-app-pub-3940256099942544/9214589741",
  interstitialId: "ca-app-pub-3940256099942544/1033173712",
  rewardedId: "ca-app-pub-3940256099942544/5224354917",
};

const adsTesting = import.meta.env.VITE_ADS_TESTING !== "false";
const configuredBannerId = import.meta.env.VITE_ADMOB_ANDROID_BANNER_ID?.trim();
const configuredInterstitialId =
  import.meta.env.VITE_ADMOB_ANDROID_INTERSTITIAL_ID?.trim();
const configuredRewardedId =
  import.meta.env.VITE_ADMOB_ANDROID_REWARDED_ID?.trim();

function positiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export const appConfig = {
  debug: {
    enabled: import.meta.env.DEV || import.meta.env.VITE_DEBUG_TOOLS === "true",
  },
  levels: {
    manifestUrl: import.meta.env.VITE_HUZZLE_LEVELS_URL?.trim() ?? "",
    attemptStorageKey: "huzzle-level-attempt",
    offlineProgressStorageKey: "huzzle-offline-level-progress",
    modeStorageKey: "huzzle-level-mode",
    howToPlaySeenStorageKey: "huzzle-how-to-play-seen",
    challengeUnlockNoticeSeenStorageKey: "huzzle-challenge-unlock-notice-seen",
  },
  platform: {
    apiBaseUrl: (import.meta.env.VITE_DRYGON_API_URL ?? "").replace(/\/$/, ""),
    sessionStorageKey: "huzzle-platform-session",
    progressStorageKey: "huzzle-level-progress",
  },
  ads: {
    enabled: import.meta.env.VITE_ADS_ENABLED !== "false",
    android: {
      bannerId: adsTesting
        ? googleTestAds.bannerId
        : configuredBannerId || googleTestAds.bannerId,
      interstitialId: adsTesting
        ? googleTestAds.interstitialId
        : configuredInterstitialId || googleTestAds.interstitialId,
      rewardedId: adsTesting
        ? googleTestAds.rewardedId
        : configuredRewardedId || googleTestAds.rewardedId,
      testing: adsTesting,
    },
    interstitial: {
      casual: {
        everyCompletedLevels: positiveInteger(
          import.meta.env.VITE_AD_INTERSTITIAL_CASUAL_EVERY_LEVELS,
          3
        ),
      },
      challenge: {
        everyCompletedLevels: positiveInteger(
          import.meta.env.VITE_AD_INTERSTITIAL_CHALLENGE_EVERY_LEVELS ??
            import.meta.env.VITE_AD_INTERSTITIAL_EVERY_LEVELS,
          2
        ),
      },
    },
  },
  soundtrack: {
    initiallyMuted: false,
    initialVolume: 0.75,
    storageKey: "huzzle-music-muted",
    volumeStorageKey: "huzzle-music-volume",
  },
  sfx: {
    initiallyMuted: false,
    initialVolume: 0.75,
    storageKey: "huzzle-sfx-muted",
    volumeStorageKey: "huzzle-sfx-volume",
  },
  haptics: {
    initiallyEnabled: true,
    storageKey: "huzzle-haptics-enabled",
  },
  theme: {
    default: "system" as ThemePreference,
    storageKey: "huzzle-theme",
    colors: {
      light: "#f5f1e8",
      dark: "#101b1c",
    },
  },
} as const;

export function resolveAssetPath(path: string): string {
  return `${import.meta.env.BASE_URL}${path.replace(/^\/+/, "")}`;
}
