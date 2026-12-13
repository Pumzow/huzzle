import {
  eventsManager,
  HapticController,
  SoundManager,
  storageController,
} from "@pumzow/game-engine";
import { appConfig } from "../../config/appConfig";
import { eventDefinitions } from "../../events/gameEventDefinitions";
import { gameConfig } from "../../config/gameConfig";
import { themeManager } from "../../systems/themeManager";
import type { SoundChannel, Theme } from "../../types/gameTypes";
import { requiredElement } from "../../utils/dom";

function audioIcon(channel: SoundChannel, muted: boolean): string {
  if (channel === "soundtrack") {
    return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 18V6l10-2v12"/><circle cx="6" cy="18" r="3"/><circle cx="16" cy="16" r="3"/>${
      muted ? '<path d="m3 3 18 18"/>' : ""
    }</svg>`;
  }
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M11 5 6.5 9H3v6h3.5l4.5 4V5Z"/>${
    muted
      ? '<path d="m16 9 5 6M21 9l-5 6"/>'
      : '<path d="M15 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12"/>'
  }</svg>`;
}

function themeIcon(theme: Theme): string {
  return theme === "light"
    ? '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20.3 15.2A8.5 8.5 0 0 1 8.8 3.7 8.5 8.5 0 1 0 20.3 15.2Z"/></svg>'
    : '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3V1.5M12 22.5V21M4.22 4.22 3.16 3.16M20.84 20.84l-1.06-1.06M3 12H1.5M22.5 12H21M4.22 19.78l-1.06 1.06M20.84 3.16l-1.06 1.06"/><circle cx="12" cy="12" r="4.5"/></svg>';
}

function hapticsIcon(enabled: boolean): string {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 7.5v9M15 7.5v9M5.5 10v4M18.5 10v4"/>${
    enabled ? '<path d="M2.5 11v2M21.5 11v2"/>' : '<path d="m3 3 18 18"/>'
  }</svg>`;
}

function saveAudioPreference(
  channel: SoundChannel,
  volume: number,
  muted: boolean
): void {
  const settings =
    channel === "soundtrack" ? appConfig.soundtrack : appConfig.sfx;
  storageController.setBoolean(settings.mutedStorageKey, muted);
  if (volume > 0)
    storageController.setNumber(settings.volumeStorageKey, volume);
  eventsManager.emit(
    channel === "soundtrack"
      ? eventDefinitions.SoundtrackVolumeChanged
      : eventDefinitions.SfxVolumeChanged,
    { volume: muted ? 0 : volume }
  );
}

type AudioControl = {
  channel: SoundChannel;
  label: string;
  control: HTMLElement;
  input: HTMLInputElement;
  content: HTMLElement;
};

type VolumePointer = AudioControl & {
  pointerId: number;
  startX: number;
  startY: number;
  dragging: boolean;
  holdTimer: ReturnType<typeof globalThis.setTimeout>;
};

export function preferencesControlsMarkup(): string {
  return `<div class="settings-preferences" aria-label="Game preferences">
    <label class="preference-row preference-volume music-toggle">
      <input class="preference-volume-input music-volume" type="range" min="0" max="100" step="1" aria-label="Soundtrack volume">
      <span class="preference-volume-fill" aria-hidden="true"></span>
      <span class="preference-volume-content"></span>
    </label>
    <label class="preference-row preference-volume sfx-toggle">
      <input class="preference-volume-input sfx-volume" type="range" min="0" max="100" step="1" aria-label="Sound effects volume">
      <span class="preference-volume-fill" aria-hidden="true"></span>
      <span class="preference-volume-content"></span>
    </label>
    <button class="preference-row theme-toggle" type="button"></button>
    <button class="preference-row haptics-toggle" type="button"></button>
  </div>`;
}

export class PreferencesControls {
  private theme = themeManager.current;
  private musicVolume: number;
  private sfxVolume: number;
  private musicMuted: boolean;
  private sfxMuted: boolean;
  private hapticsEnabled = HapticController.current?.isEnabled ?? false;
  private readonly musicControl: HTMLElement;
  private readonly sfxControl: HTMLElement;
  private readonly musicInput: HTMLInputElement;
  private readonly sfxInput: HTMLInputElement;
  private readonly musicContent: HTMLElement;
  private readonly sfxContent: HTMLElement;
  private readonly hapticsButton: HTMLButtonElement;
  private readonly themeButton: HTMLButtonElement;
  private volumePointer: VolumePointer | null = null;

  constructor(root: ParentNode) {
    this.musicVolume = this.channelVolume("soundtrack");
    this.sfxVolume = this.channelVolume("sfx");
    this.musicMuted = SoundManager.current.isMuted("soundtrack");
    this.sfxMuted = SoundManager.current.isMuted("sfx");
    this.musicControl = requiredElement(root, ".music-toggle");
    this.sfxControl = requiredElement(root, ".sfx-toggle");
    this.musicInput = requiredElement(root, ".music-volume");
    this.sfxInput = requiredElement(root, ".sfx-volume");
    this.musicContent = requiredElement(
      this.musicControl,
      ".preference-volume-content"
    );
    this.sfxContent = requiredElement(
      this.sfxControl,
      ".preference-volume-content"
    );
    this.hapticsButton = requiredElement(root, ".haptics-toggle");
    this.themeButton = requiredElement(root, ".theme-toggle");
    this.musicInput.addEventListener("input", this.changeMusicVolume);
    this.sfxInput.addEventListener("input", this.changeSfxVolume);
    this.musicInput.addEventListener("pointerdown", this.startMusicVolume);
    this.sfxInput.addEventListener("pointerdown", this.startSfxVolume);
    this.musicInput.addEventListener("pointermove", this.moveVolumePointer);
    this.sfxInput.addEventListener("pointermove", this.moveVolumePointer);
    this.musicInput.addEventListener("pointerup", this.finishVolumePointer);
    this.sfxInput.addEventListener("pointerup", this.finishVolumePointer);
    this.musicInput.addEventListener("pointercancel", this.cancelVolumePointer);
    this.sfxInput.addEventListener("pointercancel", this.cancelVolumePointer);
    this.musicInput.addEventListener("click", this.preventVolumeClick);
    this.sfxInput.addEventListener("click", this.preventVolumeClick);
    this.musicInput.addEventListener("keydown", this.toggleMusicWithKeyboard);
    this.sfxInput.addEventListener("keydown", this.toggleSfxWithKeyboard);
    this.hapticsButton.addEventListener("click", this.toggleHaptics);
    this.themeButton.addEventListener("click", this.toggleTheme);
    this.render();
  }

  refresh(): void {
    this.theme = themeManager.current;
    this.musicVolume = this.channelVolume("soundtrack");
    this.sfxVolume = this.channelVolume("sfx");
    this.musicMuted = SoundManager.current.isMuted("soundtrack");
    this.sfxMuted = SoundManager.current.isMuted("sfx");
    this.hapticsEnabled = HapticController.current?.isEnabled ?? false;
    this.render();
  }

  destroy(): void {
    this.musicInput.removeEventListener("input", this.changeMusicVolume);
    this.sfxInput.removeEventListener("input", this.changeSfxVolume);
    this.musicInput.removeEventListener("pointerdown", this.startMusicVolume);
    this.sfxInput.removeEventListener("pointerdown", this.startSfxVolume);
    this.musicInput.removeEventListener("pointermove", this.moveVolumePointer);
    this.sfxInput.removeEventListener("pointermove", this.moveVolumePointer);
    this.musicInput.removeEventListener("pointerup", this.finishVolumePointer);
    this.sfxInput.removeEventListener("pointerup", this.finishVolumePointer);
    this.musicInput.removeEventListener(
      "pointercancel",
      this.cancelVolumePointer
    );
    this.sfxInput.removeEventListener(
      "pointercancel",
      this.cancelVolumePointer
    );
    this.musicInput.removeEventListener("click", this.preventVolumeClick);
    this.sfxInput.removeEventListener("click", this.preventVolumeClick);
    this.musicInput.removeEventListener(
      "keydown",
      this.toggleMusicWithKeyboard
    );
    this.sfxInput.removeEventListener("keydown", this.toggleSfxWithKeyboard);
    this.clearVolumePointer();
    this.hapticsButton.removeEventListener("click", this.toggleHaptics);
    this.themeButton.removeEventListener("click", this.toggleTheme);
  }

  private changeMusicVolume = () => {
    if (this.ignoreNativePointerInput(this.musicInput, this.musicVolume))
      return;
    this.musicVolume = this.applyVolume("soundtrack", this.musicInput);
    this.renderAudioControl(
      this.musicControl,
      this.musicInput,
      this.musicContent,
      "soundtrack",
      "Soundtrack",
      this.musicVolume
    );
  };

  private changeSfxVolume = () => {
    if (this.ignoreNativePointerInput(this.sfxInput, this.sfxVolume)) return;
    this.sfxVolume = this.applyVolume("sfx", this.sfxInput);
    this.renderAudioControl(
      this.sfxControl,
      this.sfxInput,
      this.sfxContent,
      "sfx",
      "Sound effects",
      this.sfxVolume
    );
  };

  private startMusicVolume = (event: PointerEvent) => {
    this.startVolumePointer(event, this.musicAudioControl());
  };

  private startSfxVolume = (event: PointerEvent) => {
    this.startVolumePointer(event, this.sfxAudioControl());
  };

  private moveVolumePointer = (event: PointerEvent) => {
    const pointer = this.volumePointer;
    if (!pointer || pointer.pointerId !== event.pointerId) return;
    if (!pointer.dragging) {
      const distance = Math.hypot(
        event.clientX - pointer.startX,
        event.clientY - pointer.startY
      );
      if (distance < 6) return;
      pointer.dragging = true;
      globalThis.clearTimeout(pointer.holdTimer);
    }
    this.setVolumeFromPointer(pointer, event.clientX);
  };

  private finishVolumePointer = (event: PointerEvent) => {
    const pointer = this.volumePointer;
    if (!pointer || pointer.pointerId !== event.pointerId) return;
    globalThis.clearTimeout(pointer.holdTimer);
    if (pointer.dragging) {
      this.setVolumeFromPointer(pointer, event.clientX);
    } else {
      this.toggleAudio(pointer);
    }
    this.volumePointer = null;
  };

  private cancelVolumePointer = () => {
    this.clearVolumePointer();
    this.render();
  };

  private preventVolumeClick = (event: MouseEvent) => {
    event.preventDefault();
  };

  private toggleMusicWithKeyboard = (event: KeyboardEvent) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    this.toggleAudio(this.musicAudioControl());
  };

  private toggleSfxWithKeyboard = (event: KeyboardEvent) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    this.toggleAudio(this.sfxAudioControl());
  };

  private toggleHaptics = () => {
    const controller = HapticController.current;
    if (!controller) return;
    this.hapticsEnabled = !controller.isEnabled;
    controller.toggle(this.hapticsEnabled);
    storageController.setBoolean(
      appConfig.haptics.storageKey,
      this.hapticsEnabled
    );
    if (this.hapticsEnabled) {
      controller.play(gameConfig.haptics.connection);
    }
    this.renderHapticsButton();
  };

  private toggleTheme = () => {
    this.theme = themeManager.toggle();
    this.renderThemeButton();
  };

  private render(): void {
    this.renderAudioControl(
      this.musicControl,
      this.musicInput,
      this.musicContent,
      "soundtrack",
      "Soundtrack",
      this.musicVolume
    );
    this.renderAudioControl(
      this.sfxControl,
      this.sfxInput,
      this.sfxContent,
      "sfx",
      "Sound effects",
      this.sfxVolume
    );
    this.renderThemeButton();
    this.hapticsButton.hidden = !HapticController.current;
    this.renderHapticsButton();
  }

  private renderAudioControl(
    control: HTMLElement,
    input: HTMLInputElement,
    content: HTMLElement,
    channel: SoundChannel,
    label: string,
    volume: number
  ): void {
    const muted = this.isChannelMuted(channel);
    const displayedVolume = muted
      ? SoundManager.current.getVolume(channel)
      : volume;
    const percentage = Math.round(displayedVolume * 100);
    control.style.setProperty("--preference-volume", `${percentage}%`);
    control.classList.toggle("is-muted", muted);
    input.value = String(percentage);
    input.setAttribute("aria-valuetext", muted ? "Muted" : `${percentage}%`);
    content.innerHTML = `${audioIcon(
      channel,
      muted
    )}<strong>${label}</strong><small>${
      muted ? "Off" : `${percentage}%`
    }</small>`;
  }

  private channelVolume(channel: SoundChannel): number {
    return SoundManager.current.isMuted(channel)
      ? 0
      : SoundManager.current.getVolume(channel);
  }

  private applyVolume(channel: SoundChannel, input: HTMLInputElement): number {
    const volume = Number(input.value) / 100;
    const muted = volume === 0;
    this.setChannelMuted(channel, muted);
    saveAudioPreference(channel, volume, muted);
    return volume;
  }

  private startVolumePointer(event: PointerEvent, control: AudioControl): void {
    this.clearVolumePointer();
    control.input.focus({ preventScroll: true });
    control.input.setPointerCapture(event.pointerId);
    const holdTimer = globalThis.setTimeout(() => {
      const activePointer = this.volumePointer;
      if (!activePointer || activePointer.pointerId !== event.pointerId) return;
      activePointer.dragging = true;
      this.setVolumeFromPointer(activePointer, activePointer.startX);
    }, 220);
    const pointer: VolumePointer = {
      ...control,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      dragging: false,
      holdTimer,
    };
    this.volumePointer = pointer;
  }

  private setVolumeFromPointer(control: AudioControl, clientX: number): void {
    const bounds = control.control.getBoundingClientRect();
    const percentage = Math.round(
      Math.min(1, Math.max(0, (clientX - bounds.left) / bounds.width)) * 100
    );
    control.input.value = String(percentage);
    const volume = this.applyVolume(control.channel, control.input);
    this.setChannelVolume(control.channel, volume);
    this.renderAudioControl(
      control.control,
      control.input,
      control.content,
      control.channel,
      control.label,
      volume
    );
  }

  private toggleAudio(control: AudioControl): void {
    const muted = this.isChannelMuted(control.channel);
    const volume = muted ? SoundManager.current.getVolume(control.channel) : 0;
    this.setChannelMuted(control.channel, !muted);
    saveAudioPreference(control.channel, volume, !muted);
    this.setChannelVolume(control.channel, volume);
    this.renderAudioControl(
      control.control,
      control.input,
      control.content,
      control.channel,
      control.label,
      volume
    );
  }

  private setChannelVolume(channel: SoundChannel, volume: number): void {
    if (channel === "soundtrack") this.musicVolume = volume;
    else this.sfxVolume = volume;
  }

  private isChannelMuted(channel: SoundChannel): boolean {
    return channel === "soundtrack" ? this.musicMuted : this.sfxMuted;
  }

  private setChannelMuted(channel: SoundChannel, muted: boolean): void {
    if (channel === "soundtrack") this.musicMuted = muted;
    else this.sfxMuted = muted;
  }

  private ignoreNativePointerInput(
    input: HTMLInputElement,
    currentVolume: number
  ): boolean {
    const pointer = this.volumePointer;
    if (!pointer || pointer.input !== input || pointer.dragging) return false;
    input.value = String(Math.round(currentVolume * 100));
    return true;
  }

  private clearVolumePointer(): void {
    if (!this.volumePointer) return;
    globalThis.clearTimeout(this.volumePointer.holdTimer);
    this.volumePointer = null;
  }

  private musicAudioControl(): AudioControl {
    return {
      channel: "soundtrack",
      label: "Soundtrack",
      control: this.musicControl,
      input: this.musicInput,
      content: this.musicContent,
    };
  }

  private sfxAudioControl(): AudioControl {
    return {
      channel: "sfx",
      label: "Sound effects",
      control: this.sfxControl,
      input: this.sfxInput,
      content: this.sfxContent,
    };
  }

  private renderThemeButton(): void {
    const nextTheme = this.theme === "light" ? "dark" : "light";
    this.themeButton.setAttribute("aria-label", `Switch to ${nextTheme} mode`);
    this.themeButton.setAttribute(
      "aria-pressed",
      String(this.theme === "dark")
    );
    this.themeButton.innerHTML = `${themeIcon(
      this.theme
    )}<strong>Theme</strong><small>${
      this.theme === "light" ? "Light" : "Dark"
    }</small>`;
  }

  private renderHapticsButton(): void {
    this.hapticsButton.setAttribute(
      "aria-label",
      `${this.hapticsEnabled ? "Disable" : "Enable"} haptics`
    );
    this.hapticsButton.setAttribute(
      "aria-pressed",
      String(this.hapticsEnabled)
    );
    this.hapticsButton.innerHTML = `${hapticsIcon(
      this.hapticsEnabled
    )}<strong>Haptics</strong><small>${
      this.hapticsEnabled ? "On" : "Off"
    }</small>`;
  }
}
