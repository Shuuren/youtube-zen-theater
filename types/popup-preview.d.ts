interface Window {
  setPreviewPage?: (page: string) => void;
  YT_PREVIEW?: string;
  YT_EXTRAS_PREVIEW?: { home: string; watch: string; player: string };
  showExtrasPreview?: (key: string | null) => void;
  updateExtrasPreview?: (settings: import('../popup/popup.js').PopupSettings) => void;
  startAnimationDemo?: (settings: import('../popup/popup.js').PopupSettings, first?: string) => void;
  updateAnimationDemo?: (settings: import('../popup/popup.js').PopupSettings) => void;
  stopAnimationDemo?: () => void;
  introZenPreview?: (page: string) => void;
  introMotionPreview?: (page: string) => void;
  yugenAdvanced?: { say(text: string, undoable?: boolean): void; download(name: string, text: string): void };
  getPopupSettings?: () => import('../popup/popup.js').PopupSettings;
  replaceSettings?: (values: Record<string, boolean | string>) => Promise<void>;
  yugenTransfer?: {
    exportSettings(current: Record<string, boolean | number | string | null>): string;
    importSettings(text: string): Record<string, boolean | string>;
    settingDifferences(a: Record<string, boolean | number | string | null>, b: Record<string, boolean | number | string | null>): number;
    defaults(): Record<string, boolean | string>;
    pick(current: Record<string, boolean | number | string | null>): Record<string, boolean | string>;
  };
  updateSettingsSummary?: (settings: import('../popup/popup.js').PopupSettings) => void;
  updateMotionPreview?: (settings: import('../popup/popup.js').PopupSettings) => void;
  showMotionPreview?: (shown: boolean) => void;
  updateZenPreview?: (settings: import('../popup/popup.js').PopupSettings) => void;
  renderPreviewScene: (settings: import('../popup/popup.js').PopupSettings, open: 'playlist' | null) => void;
}
