/** Whether videos are played by Safari's engine, as in Safari and in every browser on iOS */
export const usesSafarisPlayer = () =>
  typeof window !== "undefined" && "WebKitPlaybackTargetAvailabilityEvent" in window;
