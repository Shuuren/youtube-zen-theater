interface Window {
  createTheaterCookie(): {
    load(): Promise<void>;
    sync(want: boolean): void;
    own(): 'default' | 'theater' | null;
  };
}
