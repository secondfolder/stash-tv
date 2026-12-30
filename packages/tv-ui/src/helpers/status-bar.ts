/**
 * Whether the browser draws the page behind the phone's status bar without saying so: `env(safe-area-inset-top)` is 0,
 * and the viewport starts below it, but what's scrolled off the top of the page still shows there. Only Safari on an
 * iPhone, from iOS 26. As an app on the home screen the page starts at the top of the screen instead.
 *
 * @see docs/state-and-config.md § "Behind the status bar"
 */
export function drawsBehindStatusBar({ userAgent, standalone }: { userAgent: string; standalone?: boolean }) {
  if (standalone || !userAgent.includes("iPhone")) return false;
  // Not the iOS version, which Safari's stopped telling. Other iOS browsers give their own version instead of this
  const version = /Version\/(\d+)\S* .*Safari\//.exec(userAgent)?.[1];
  return version !== undefined && Number(version) >= 26;
}

/** Has the page's CSS make room behind the status bar (`--status-bar-room`, in `useViewportRotate.css`) */
export function markBehindStatusBar() {
  // Only Safari on iOS has `standalone`, so the types don't
  const standalone = "standalone" in navigator && navigator.standalone === true;
  document.documentElement.toggleAttribute(
    "data-behind-status-bar",
    drawsBehindStatusBar({ userAgent: navigator.userAgent, standalone }),
  );
}
