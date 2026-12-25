interface Window {
  createChatExit(start: () => boolean, resizePlayer: () => void): {
    attach(panel: Element | null, enabled: boolean): void;
    commit(): void;
    defer(button: Element & {click(): void}): boolean;
    detach(): void;
  };
  createPanelMotion(resizePlayer: () => void): {
    bind(): void;
    escape(close?: Element & {click(): void}): void;
    sync(root: Element | null, panel: Element | null, enabled: boolean): void;
    finish(): void;
    reset(): void;
  };
}
