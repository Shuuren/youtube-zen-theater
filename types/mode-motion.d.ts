interface Window {
  createModeMotion(enabled: () => boolean, inYugen: () => boolean): {
    run(change: () => void | Promise<void>): void;
    withYoutube(change: () => void): boolean;
    finish(): void;
    available(): boolean;
    settled(next: () => void): void;
  };
}
