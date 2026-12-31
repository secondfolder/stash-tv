import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faSpinner, faXmark } from "@fortawesome/free-solid-svg-icons";
import { default as cx } from "classnames";
import React, { useCallback, useEffect, useRef } from "react";
import { animate, motion, useMotionValue, useTransform } from "framer-motion";
import "./SideDrawer.scss";
import { useTvConfig } from "../../../config/tvConfig";
import useOverflowIndicators from "../../../shared/hooks/useOverflowIndicators";
import { useGlobalState } from "../../../base/globalState";
import { useWindowSize } from "../../../shared/hooks/useWindowSize";
import { useSafeInsets } from "../../../shared/hooks/useSafeInsets";
import { useShallow } from "zustand/react/shallow";
import { useLatest } from "react-use";

const DEFAULT_WIDTH = 400;

/** The narrowest the feed's squeezed to beside the drawer (see `besideFeed`): with less room it's covered instead */
const MIN_FEED_WIDTH_BESIDE = 320;

/** At rest once it's this close to where it's going, as a fraction of its width, and this slow (per second) */
const rest = { restDelta: 0.001, restSpeed: 0.1 };
const openingSpring = { type: "spring", mass: 0.3, stiffness: 600, damping: 26, ...rest } as const;
const closingSpring = { type: "spring", mass: 0.3, stiffness: 210, damping: 20, ...rest } as const;

type Props = {
  children?: React.ReactNode;
  title?: string | React.ReactNode;
  closeDisabled?: boolean | "because loading";
  className?: string;
  visibleBackdrop?: boolean;
  /** Shown above the body, staying put as the body scrolls */
  header?: React.ReactNode;
  /** When this changes, the body scrolls back to the top (e.g. when it shows something else) */
  scrollKey?: unknown;
  /** Shown in the footer in place of the title */
  footer?: React.ReactNode;
  /**
   * How wide the drawer is, not counting the safe area's inset: 400px if not given. Never more than 80% of the screen.
   * A change animates, the drawer staying against the edge of the screen
   */
  width?: number;
  /**
   * Squeeze the feed into the room beside the drawer while it's open, rather than covering it, so it can still be seen
   * and used (e.g. a channel previewed while it's edited). Only when that room's at least `MIN_FEED_WIDTH_BESIDE`.
   *
   * @see docs/settings-panel.md § "Layout"
   */
  besideFeed?: boolean;
};

export default function SideDrawer({
  children,
  title,
  closeDisabled,
  className,
  visibleBackdrop = true,
  header,
  scrollKey,
  footer,
  width,
  besideFeed,
}: Props) {
  const bodyRef = useRef<HTMLDivElement>(null);

  const { showGuideOverlay, leftHandedUi } = useTvConfig(
    useShallow((state) => ({
      showGuideOverlay: state.showGuideOverlay,
      leftHandedUi: state.leftHandedUi,
    })),
  );
  const { showSettings, set: setGlobalState } = useGlobalState(
    useShallow((state) => ({
      showSettings: state.showSettings,
      set: state.set,
    })),
  );

  // How wide it is with its safe area inset, as its CSS has it (never more than 80% of the screen)
  const { width: windowWidth } = useWindowSize();
  const safeInsets = useSafeInsets();
  const outerWidth = Math.min(
    (width ?? DEFAULT_WIDTH) + (leftHandedUi ? safeInsets.left : safeInsets.right),
    windowWidth * 0.8,
  );
  const feedBeside = !!besideFeed && showSettings && windowWidth - outerWidth >= MIN_FEED_WIDTH_BESIDE;
  useFeedInsets(feedBeside ? outerWidth : 0, !!leftHandedUi);

  // How far out it is, from 0 (closed) to 1 (open): a fraction of its width, so it can change width (see `width`)
  // while open without being measured, staying against the edge of the screen
  const x = useMotionValue(0);

  /** Slides it to open (1) or closed (0), calling `onRest` once it's there, unless it's sent the other way first */
  const slide = useCallback(
    (to: 0 | 1, { immediate, onRest }: { immediate?: boolean; onRest: () => void }) => {
      if (immediate) {
        x.jump(to);
        onRest();
      } else animate(x, to, { ...(to ? openingSpring : closingSpring), onComplete: onRest });
    },
    [x],
  );
  const open = useCallback(
    (immediate?: boolean) => slide(1, { immediate, onRest: () => setGlobalState("showSettings", true) }),
    [slide, setGlobalState],
  );
  const close = useCallback(
    (immediate?: boolean) => {
      if (closeDisabled) open();
      else slide(0, { immediate, onRest: () => setGlobalState("showSettings", false) });
    },
    [slide, open, closeDisabled, setGlobalState],
  );

  const latestActions = useLatest({ open, close });
  const showSettingsFirstTimeRef = useRef(true);
  useEffect(() => {
    if (showSettings) latestActions.current.open(showSettingsFirstTimeRef.current);
    else latestActions.current.close(showGuideOverlay);
    showSettingsFirstTimeRef.current = false;
  }, [showSettings, showGuideOverlay]);

  const overlayOpacity = useTransform(x, (open) => (visibleBackdrop ? 0.2 * open : 0));
  const underlayDisplay = useTransform(x, (open) => (open > 0 ? "block" : "none"));
  // Off the screen by the part of it that isn't out yet
  const transform = useTransform(x, (open) => `translateX(${(1 - open) * (leftHandedUi ? -100 : 100)}%)`);

  // It's a custom property, which the style types don't know of
  const widthStyle = width ? ({ "--drawer-width": `${width}px` } as object) : {};

  let closeButton = null;
  if (closeDisabled === "because loading") {
    closeButton = <FontAwesomeIcon className="action close-button" icon={faSpinner} pulse />;
  } else if (!closeDisabled) {
    closeButton = (
      <button
        className="action close-button"
        data-testid="SideDrawer--closeButton"
        onClick={() => setGlobalState("showSettings", false)}
        type="button"
      >
        <FontAwesomeIcon icon={faXmark} />
        <span className="sr-only">Close settings</span>
      </button>
    );
  }

  const bodyScrollClasses = useOverflowIndicators(bodyRef);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `scrollKey` changing is what scrolls it back
  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [scrollKey]);

  /* -------------------------------- Component ------------------------------- */

  return (
    <>
      {/* In the page, not fixed over it, so that it shows behind the status bar too */}
      <motion.div className="settings-underlay" style={{ display: underlayDisplay }}>
        {/* Not over the feed beside it, which can still be used */}
        {!feedBeside && (
          <motion.div className="settings-overlay" style={{ opacity: overlayOpacity }} onClick={() => close()} />
        )}
        <motion.div
          className={cx("side-drawer-background", { "left-handed": leftHandedUi })}
          style={{ transform, ...widthStyle }}
        />
      </motion.div>
      <motion.div
        className={cx("SideDrawer", className, { "left-handed": leftHandedUi })}
        data-testid="SideDrawer"
        style={{ transform, ...widthStyle }}
      >
        <div className="content">
          {header && <div className="header">{header}</div>}
          <div className={cx("body", bodyScrollClasses)} ref={bodyRef}>
            {children}
          </div>

          <div className="footer">
            {footer ?? <h2>{title}</h2>}
            {closeButton}
          </div>
        </div>
      </motion.div>
    </>
  );
}

/**
 * Keep the feed out from under the drawer, by `inset` px on its side: the `--feed-inset-left` and `--feed-inset-right`
 * on `<html>`, which the feed and what's over it are laid out within. They're registered properties, so a change
 * animates (see `SideDrawer.scss`).
 */
function useFeedInsets(inset: number, leftHanded: boolean) {
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--feed-inset-left", `${leftHanded ? inset : 0}px`);
    root.style.setProperty("--feed-inset-right", `${leftHanded ? 0 : inset}px`);
    useGlobalState.getState().set("feedBesideDrawer", inset > 0);
  }, [inset, leftHanded]);
  // Animated back as the drawer goes
  useEffect(
    () => () => {
      document.documentElement.style.setProperty("--feed-inset-left", "0px");
      document.documentElement.style.setProperty("--feed-inset-right", "0px");
      useGlobalState.getState().set("feedBesideDrawer", false);
    },
    [],
  );
}
