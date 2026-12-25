interface Window {
  createWatchReturns(watch: {
    readonly root: Element | null;
    readonly active: boolean;
    readonly timeReturn: 'video' | 'inline' | 'both' | 'off';
    readonly videoReturn: boolean;
    readonly animations: boolean;
    headerControls: string;
    headerHeight: number;
    target: (url: string) => string;
    hasOverlay: () => boolean;
    editable: (target: Element | null) => boolean;
    visible: (element: Element) => boolean;
  }): {
    bind(): void;
    reset(): void;
    fullscreenChange(): void;
    preferenceChanged(): void;
    scroll(): void;
    update(): void;
    away(): boolean;
    up(): void;
  };
}
