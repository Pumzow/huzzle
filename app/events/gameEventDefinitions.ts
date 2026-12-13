import {
  SceneEventDefinitions,
  type EventDefinition,
} from "@pumzow/game-engine";

export const eventDefinitions = {
  GameEntered: { name: "game:entered" },
  GamePaused: { name: "game:paused" },
  GameResumed: { name: "game:resumed" },
  SoundtrackVolumeChanged: { name: "audio:soundtrack-volume-changed" },
  SfxVolumeChanged: { name: "audio:sfx-volume-changed" },
  SceneEntered: SceneEventDefinitions.SceneEntered,
  StartGame: { name: "menu:start-game" },
  NextButton: { name: "puzzle:next-button" },
  BangUpStart: { name: "effect:bang-up-start" },
  BangUpEnd: { name: "effect:bang-up-end" },
  TilePickedUp: { name: "puzzle:tile-picked-up" },
  TilePlaced: { name: "puzzle:tile-placed" },
  PuzzleSettingsVisibilityChanged: { name: "puzzle:settings-visibility-changed" },
  TilesCombined: { name: "puzzle:tiles-combined" },
  CompletionStarShown: { name: "puzzle:completion-star-shown" },
  LevelCompleted: { name: "puzzle:level-completed" },
} satisfies Record<string, EventDefinition>;
