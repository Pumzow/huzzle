import { SceneManager } from "@pumzow/game-engine";
import { SettingsPanel, settingsPanelMarkup } from "../panels/settingsPanel";
import type { SceneRoute } from "../../types/sceneTypes";
import { brandMarkup } from "./brand";

export function appHeaderMarkup(): string {
  return `<header class="topbar" hidden>
    <div class="topbar-start"><button class="menu-back" type="button" aria-label="Back to main menu" hidden>&larr; <span>Menu</span></button></div>
    ${brandMarkup("topbar-brand")}
    <div class="topbar-end">${settingsPanelMarkup()}</div>
  </header>`;
}

export class AppHeader {
  private static instance: AppHeader | null = null;

  static get current(): AppHeader | null {
    return AppHeader.instance;
  }

  private readonly element: HTMLElement;
  private readonly settings: SettingsPanel;
  private readonly backButton: HTMLButtonElement | null;

  constructor(private readonly root: HTMLElement) {
    if (AppHeader.instance)
      throw new Error("AppHeader is already initialized.");
    AppHeader.instance = this;
    this.element = root.querySelector<HTMLElement>(".topbar")!;
    this.settings = new SettingsPanel(root);
    this.backButton = root.querySelector<HTMLButtonElement>(".menu-back");
    this.backButton?.addEventListener("click", this.handleBack);
  }

  refresh(): void {
    this.settings.refresh();
  }

  setScene(sceneName: SceneRoute): void {
    this.root.dataset.scene = sceneName;
    const visible = sceneName !== "gameIntro";
    this.element.hidden = !visible;
    if (this.backButton) {
      this.backButton.hidden =
        sceneName !== "puzzle" && sceneName !== "customPuzzle";
    }
    if (visible) this.refresh();
  }

  destroy(): void {
    if (AppHeader.instance === this) AppHeader.instance = null;
    this.settings.destroy();
    this.backButton?.removeEventListener("click", this.handleBack);
  }

  private handleBack = () => SceneManager.current.loadScene("mainMenu");
}
