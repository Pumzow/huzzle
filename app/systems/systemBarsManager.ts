import {
  Capacitor,
  SystemBars,
  SystemBarsStyle,
} from "@capacitor/core";

class SystemBarsManager {
  private frameId: number | null = null;

  sync(): void {
    if (typeof document === "undefined") return;
    if (this.frameId !== null) cancelAnimationFrame(this.frameId);
    this.frameId = requestAnimationFrame(() => {
      this.frameId = null;
      this.apply();
    });
  }

  private apply(): void {
    const root = document.documentElement;
    const color = getComputedStyle(root).getPropertyValue("--cream").trim();
    if (color) {
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", color);
    }

    if (!Capacitor.isNativePlatform()) return;
    const style = root.dataset.theme === "light"
      ? SystemBarsStyle.Light
      : SystemBarsStyle.Dark;
    void SystemBars.setStyle({ style }).catch((error: unknown) => {
      console.warn("[SystemBarsManager] Unable to update system bars.", error);
    });
  }
}

export const systemBarsManager = new SystemBarsManager();
