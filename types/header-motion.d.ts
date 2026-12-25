interface Window {
  createHeaderMotion(height: number): {
    update(y: number, open: boolean, scrolling: boolean, animate: boolean): void;
    reset(): void;
    moving(): boolean;
  };
}
