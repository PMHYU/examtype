import type { LeaveReason } from "@/lib/student-types";

export type { LeaveReason };

type Handlers = {
  onLeave: (reasons: LeaveReason[], unloading: boolean) => void;
  onPasteBlocked: () => void;
  onFocusAway?: (away: boolean) => void;
};

type KeyboardLockApi = { lock(keys?: string[]): Promise<void>; unlock(): void };
function keyboardApi(): KeyboardLockApi | undefined {
  return (navigator as Navigator & { keyboard?: KeyboardLockApi }).keyboard;
}

const DEBOUNCE_MS = 300;
const BLUR_GRACE_MS = 5_000;

const BLOCKED_CTRL_KEYS = new Set(["p", "f", "g", "s", "o", "u", "h", "j", "w", "t", "n", "=", "+", "-", "0"]);
const BLOCKED_PLAIN_KEYS = new Set(["F3", "F5", "F7", "F11", "F12"]);

export class Lockdown {
  private handlers: Handlers;
  private active = false;
  private pending = new Set<LeaveReason>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private blurTimer: ReturnType<typeof setTimeout> | null = null;
  private wasFullscreen = Lockdown.isFullscreen();

  constructor(handlers: Handlers) {
    this.handlers = handlers;
  }

  static fullscreenSupported(): boolean {
    return typeof document !== "undefined" && document.fullscreenEnabled === true;
  }

  static isFullscreen(): boolean {
    return typeof document !== "undefined" && document.fullscreenElement !== null;
  }

  static async enterFullscreen(): Promise<boolean> {
    if (!Lockdown.fullscreenSupported()) return false;
    if (Lockdown.isFullscreen()) return true;
    try {
      await Promise.race([
        document.documentElement.requestFullscreen({ navigationUI: "hide" }),
        new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 3_000)),
      ]);
    } catch {
      return false;
    }
    try {
      await keyboardApi()?.lock();
    } catch {
    }
    return true;
  }

  static async exitFullscreen(): Promise<void> {
    keyboardApi()?.unlock();
    if (Lockdown.isFullscreen()) {
      try {
        await document.exitFullscreen();
      } catch {
      }
    }
  }

  start(): void {
    if (this.active) return;
    this.active = true;
    this.wasFullscreen = Lockdown.isFullscreen();

    document.addEventListener("visibilitychange", this.onVisibilityChange);
    window.addEventListener("blur", this.onBlur);
    window.addEventListener("focus", this.onFocus);
    document.addEventListener("fullscreenchange", this.onFullscreenChange);
    window.addEventListener("beforeunload", this.onBeforeUnload);
    window.addEventListener("pagehide", this.onPageHide);

    document.addEventListener("keydown", this.onKeyDown, true);
    document.addEventListener("paste", this.onPaste, true);
    document.addEventListener("drop", this.onPaste, true);
    document.addEventListener("copy", this.prevent, true);
    document.addEventListener("cut", this.prevent, true);
    document.addEventListener("contextmenu", this.prevent, true);
    document.addEventListener("dragstart", this.prevent, true);
    window.addEventListener("wheel", this.onWheel, { passive: false, capture: true });
  }

  stop(): void {
    if (!this.active) return;
    this.active = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.cancelBlur();
    this.pending.clear();

    document.removeEventListener("visibilitychange", this.onVisibilityChange);
    window.removeEventListener("blur", this.onBlur);
    window.removeEventListener("focus", this.onFocus);
    document.removeEventListener("fullscreenchange", this.onFullscreenChange);
    window.removeEventListener("beforeunload", this.onBeforeUnload);
    window.removeEventListener("pagehide", this.onPageHide);
    document.removeEventListener("keydown", this.onKeyDown, true);
    document.removeEventListener("paste", this.onPaste, true);
    document.removeEventListener("drop", this.onPaste, true);
    document.removeEventListener("copy", this.prevent, true);
    document.removeEventListener("cut", this.prevent, true);
    document.removeEventListener("contextmenu", this.prevent, true);
    document.removeEventListener("dragstart", this.prevent, true);
    window.removeEventListener("wheel", this.onWheel, { capture: true });
  }

  private cancelBlur(): boolean {
    if (!this.blurTimer) return false;
    clearTimeout(this.blurTimer);
    this.blurTimer = null;
    this.handlers.onFocusAway?.(false);
    return true;
  }

  private trigger(reason: LeaveReason): void {
    if (!this.active) return;
    if (this.cancelBlur()) this.pending.add("window_blur");
    this.pending.add(reason);
    if (!this.timer) {
      this.timer = setTimeout(() => this.flush(false), DEBOUNCE_MS);
    }
  }

  private flush(unloading: boolean): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.pending.size === 0) return;
    const reasons = [...this.pending];
    this.pending.clear();
    this.handlers.onLeave(reasons, unloading);
  }

  private onVisibilityChange = () => {
    if (document.visibilityState === "hidden") this.trigger("tab_hidden");
  };

  private onBlur = () => {
    if (!this.active) return;
    if (document.visibilityState === "visible" && Lockdown.isFullscreen()) {
      if (this.blurTimer) return;
      this.handlers.onFocusAway?.(true);
      this.blurTimer = setTimeout(() => {
        this.blurTimer = null;
        this.handlers.onFocusAway?.(false);
        if (!document.hasFocus()) this.trigger("window_blur");
      }, BLUR_GRACE_MS);
      return;
    }
    this.trigger("window_blur");
  };

  private onFocus = () => {
    this.cancelBlur();
  };

  private onFullscreenChange = () => {
    const nowFullscreen = Lockdown.isFullscreen();
    if (this.wasFullscreen && !nowFullscreen) this.trigger("fullscreen_exit");
    this.wasFullscreen = nowFullscreen;
  };

  private onBeforeUnload = (event: BeforeUnloadEvent) => {
    event.preventDefault();
    event.returnValue = "";
    if (this.cancelBlur()) this.pending.add("window_blur");
    this.pending.add("page_unload");
    this.flush(true);
  };

  private onPageHide = () => {
    if (this.cancelBlur()) this.pending.add("window_blur");
    this.pending.add("page_unload");
    this.flush(true);
  };

  private prevent = (event: Event) => {
    event.preventDefault();
  };

  private onPaste = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
    this.handlers.onPasteBlocked();
  };

  private onKeyDown = (event: KeyboardEvent) => {
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    const ctrl = event.ctrlKey || event.metaKey;

    const blocked =
      (ctrl && BLOCKED_CTRL_KEYS.has(key)) ||
      (ctrl && event.shiftKey && ["i", "j", "c"].includes(key)) ||
      (ctrl && key === "r") ||
      (event.altKey && (key === "ArrowLeft" || key === "ArrowRight")) ||
      BLOCKED_PLAIN_KEYS.has(key);

    if (blocked) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  private onWheel = (event: WheelEvent) => {
    if (event.ctrlKey) event.preventDefault();
  };
}
