import { describe, expect, test } from "bun:test";
import {
  SoundEngine,
  type AudioBackend,
  type SoundPlayback,
} from "@soundtool/engine";
import { huzzleSoundGraph } from "../../app/config/soundGraph";
import { eventDefinitions } from "../../app/events/gameEventDefinitions";
import { AdsEventDefinitions } from "@pumzow/game-engine";

class FakeAudioBackend implements AudioBackend {
  readonly played: SoundPlayback[] = [];
  readonly stoppedGroups: string[] = [];
  readonly stoppedSounds: string[] = [];
  readonly volumeUpdates: Array<{ soundId: string; volume: number }> = [];
  readonly busVolumeUpdates: Array<{ bus: string; volume: number }> = [];
  readonly channelVolumeUpdates: Array<{ channel: string; volume: number }> = [];
  stoppedAll = 0;

  async preload(): Promise<void> {}
  play(playback: SoundPlayback): void { this.played.push(playback); }
  stopAll(): void { this.stoppedAll += 1; }
  stopGroup(group: string): void { this.stoppedGroups.push(group); }
  stopSound(soundId: string): void { this.stoppedSounds.push(soundId); }
  setBusVolume(bus: string, volume: number): void {
    this.busVolumeUpdates.push({ bus, volume });
  }
  setChannelVolume(channel: string, volume: number): void {
    this.channelVolumeUpdates.push({ channel, volume });
  }
  updateSoundVolume(soundId: string, volume: number): void {
    this.volumeUpdates.push({ soundId, volume });
  }
  destroy(): void { this.stopAll(); }
}

async function createSoundEngine(backend: FakeAudioBackend): Promise<SoundEngine> {
  const engine = new SoundEngine(huzzleSoundGraph, {
    backend,
    resolveSource: (source) => `/assets/${source}`,
  });
  await engine.preload();
  return engine;
}

describe("Huzzle sound graph", () => {
  test("routes game events to the configured sounds and changes", async () => {
    const backend = new FakeAudioBackend();
    const engine = await createSoundEngine(backend);

    await engine.emit(eventDefinitions.GameEntered.name);
    await engine.emit(eventDefinitions.SceneEntered.name, { sceneName: "mainMenu" });
    await engine.emit(eventDefinitions.SceneEntered.name, { sceneName: "puzzle" });
    await engine.emit(eventDefinitions.SceneEntered.name, { sceneName: "customPuzzle" });
    await engine.emit(eventDefinitions.SceneEntered.name, { sceneName: "gameIntro" });
    await engine.emit(eventDefinitions.StartGame.name);
    await engine.emit(eventDefinitions.TilePlaced.name);
    await engine.emit(eventDefinitions.TilesCombined.name, { connectedTileCount: 2 });
    await engine.emit(eventDefinitions.TilesCombined.name, { connectedTileCount: 4 });
    await engine.emit(eventDefinitions.LevelCompleted.name, {
      levelId: 1,
      offline: false,
      stars: 3,
      perfect: true,
    });
    await engine.emit(eventDefinitions.CompletionStarShown.name, { starNumber: 1 });
    await engine.emit(eventDefinitions.BangUpStart.name, { source: "completion-points" });
    await engine.emit(eventDefinitions.BangUpEnd.name, { source: "completion-points" });
    await engine.emit(eventDefinitions.NextButton.name);

    expect(backend.played.map(({ soundId }) => soundId).sort()).toEqual([
      "endSparkle",
      "gameLoop",
      "huzzleWinEnd",
      "introLoop",
      "move",
      "moveWin1",
      "moveWin2",
      "nextButton",
      "pointCounterWin",
      "pointsCounter",
      "starPopUp",
      "startGame",
    ]);
    expect(backend.played.find(({ soundId }) => soundId === "introLoop"))
      .toMatchObject({ loop: true, volume: 1 });
    expect(backend.played.find(({ soundId }) => soundId === "gameLoop"))
      .toMatchObject({ loop: true, volume: 0 });
    expect(backend.volumeUpdates.map(({ soundId, volume }) =>
      `${soundId}:${volume}`).sort()).toEqual([
      "gameLoop:0",
      "gameLoop:1",
      "gameLoop:1",
      "introLoop:0",
      "introLoop:0",
      "introLoop:1",
    ]);
    expect(backend.played.find(({ soundId }) => soundId === "pointsCounter"))
      .toMatchObject({ group: "sfx" });
    expect(backend.stoppedSounds).toEqual(["pointsCounter"]);
    expect(backend.played.filter(({ bus }) => bus === "sfx")
      .every(({ group }) => group === "sfx")).toBe(true);
    expect(backend.played.find(({ soundId }) => soundId === "huzzleWinEnd"))
      .toMatchObject({ source: "/assets/sounds/huzzelWinEnd.wav" });

    engine.destroy();
    expect(backend.stoppedAll).toBe(1);
  });

  test("does not play movement audio for unrelated events", async () => {
    const backend = new FakeAudioBackend();
    const engine = await createSoundEngine(backend);

    await engine.emit(eventDefinitions.TilePickedUp.name);
    await engine.emit("test:unrelated");

    expect(backend.played).toEqual([]);
    engine.destroy();
  });

  test("plays the intro loop while puzzle settings are open", async () => {
    const backend = new FakeAudioBackend();
    const engine = await createSoundEngine(backend);

    await engine.emit(eventDefinitions.GameEntered.name);
    await engine.emit(eventDefinitions.SceneEntered.name, { sceneName: "puzzle" });
    backend.volumeUpdates.length = 0;

    await engine.emit(eventDefinitions.PuzzleSettingsVisibilityChanged.name, {
      isOpen: true,
    });
    expect(backend.volumeUpdates.map(({ soundId, volume }) =>
      `${soundId}:${volume}`).sort()).toEqual(["gameLoop:0", "introLoop:1"]);

    backend.volumeUpdates.length = 0;
    await engine.emit(eventDefinitions.PuzzleSettingsVisibilityChanged.name, {
      isOpen: false,
    });
    expect(backend.volumeUpdates.map(({ soundId, volume }) =>
      `${soundId}:${volume}`).sort()).toEqual(["gameLoop:1", "introLoop:0"]);

    engine.destroy();
  });

  test("routes ad lifecycle events to graph-controlled bus muting and effect stopping", async () => {
    const backend = new FakeAudioBackend();
    const engine = await createSoundEngine(backend);

    await engine.emit(AdsEventDefinitions.AdStarted.name);
    await engine.emit(AdsEventDefinitions.AdStarted.name);
    expect(backend.busVolumeUpdates).toEqual([
      { bus: "soundtrack", volume: 0 },
      { bus: "sfx", volume: 0 },
      { bus: "soundtrack", volume: 0 },
      { bus: "sfx", volume: 0 },
    ]);
    expect(backend.stoppedGroups).toEqual(["sfx", "sfx"]);

    await engine.emit(AdsEventDefinitions.AdFinished.name);
    expect(backend.busVolumeUpdates.slice(4)).toEqual([
      { bus: "soundtrack", volume: 1 },
      { bus: "sfx", volume: 1 },
    ]);
    engine.destroy();
  });

  test("routes audio preference changes through graph channel-volume nodes", async () => {
    const backend = new FakeAudioBackend();
    const engine = await createSoundEngine(backend);

    await engine.emit(eventDefinitions.SoundtrackVolumeChanged.name, { volume: 0.4 });
    await engine.emit(eventDefinitions.SfxVolumeChanged.name, { volume: 0 });

    expect(backend.channelVolumeUpdates).toEqual([
      { channel: "soundtrack", volume: 0.4 },
      { channel: "sfx", volume: 0 },
    ]);
    engine.destroy();
  });
});
