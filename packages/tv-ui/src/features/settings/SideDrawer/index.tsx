import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faSpinner, faXmark } from "@fortawesome/free-solid-svg-icons";
import { default as cx } from "classnames";
import React, { memo, useCallback, useEffect, useMemo, useRef } from "react";
import { useSpring, animated, config, type AnimatedComponent } from "@react-spring/web";
import "./SideDrawer.scss";
import { useTvConfig } from "../../../config/tvConfig";
import useOverflowIndicators from "../../../shared/hooks/useOverflowIndicators";
import { useGlobalState } from "../../../base/globalState";
import { useWindowSize } from "../../../shared/hooks/useWindowSize";
import { useSafeInsets } from "../../../shared/hooks/useSafeInsets";
import { useShallow } from "zustand/react/shallow";

const AnimatedDivPure = memo(animated.div) as AnimatedComponent<"div">;

const DEFAULT_WIDTH = 400;

/** The narrowest the feed's squeezed to beside the drawer (see `besideFeed`): with less room it's covered instead */
const MIN_FEED_WIDTH_BESIDE = 320;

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
  const ref = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);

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
  const [{ x }, api] = useSpring(() => ({
    from: { x: 0 },
    config: {
      mass: 0.3,
      tension: 600,
      friction: 26,
    },
  }));

  const showSettingsFirstTimeRef = useRef(true);
  useEffect(() => {
    if (showSettings) {
      open({ immediate: showSettingsFirstTimeRef.current });
    } else {
      close({ immediate: showGuideOverlay });
    }
    showSettingsFirstTimeRef.current = false;
  }, [showSettings, showGuideOverlay]);

  const open = (
    { canceled, immediate }: { canceled?: boolean; immediate?: boolean } = { canceled: false, immediate: false },
  ) => {
    api.start({
      x: 1,
      immediate,
      // when cancel is true, it means that the user passed the drag right threshold
      // so we change the spring config to create a nice wobbly effect
      config: canceled
        ? {
            mass: 0.9,
            tension: 400,
            friction: 20,
          }
        : undefined,
      onRest: () => setGlobalState("showSettings", true),
    });
  };

  const close = useCallback(
    ({ immediate }: { immediate?: boolean } = { immediate: false }) => {
      if (closeDisabled) {
        open();
        return;
      }
      api.start({
        x: 0,
        immediate,
        config: { ...config.stiff },
        onRest: () => setGlobalState("showSettings", false),
      });
    },
    [api, closeDisabled],
  );

  const overlayOpacity = x.to((open) => (visibleBackdrop ? 0.2 * open : 0));
  const overlayDisplay = x.to((open) => (open > 0 ? "block" : "none"));
  const overlayStyle = useMemo(
    () => ({ display: overlayDisplay, opacity: overlayOpacity }),
    [overlayDisplay, overlayOpacity],
  );
  const onOverlayClick = useCallback(() => close(), [close]);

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

  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [scrollKey]);

  /* -------------------------------- Component ------------------------------- */

  return (
    <>
      {/* Not over the feed beside it, which can still be used */}
      {!feedBeside && (
        <AnimatedDivPure
          className={cx("settings-overlay")}
          style={overlayStyle}
          onClick={onOverlayClick}
          ref={overlayRef}
        />
      )}
      <AnimatedDivPure
        className={cx("SideDrawer", className, { "left-handed": leftHandedUi })}
        data-testid="SideDrawer"
        ref={ref}
        style={useMemo(
          () => ({
            // Off the screen by the part of it that isn't out yet
            transform: x.to((open) => `translateX(${(1 - open) * (leftHandedUi ? -100 : 100)}%)`),
            // A custom property, which the style types don't know of
            ...(width ? ({ "--drawer-width": `${width}px` } as object) : {}),
          }),
          [x, leftHandedUi, width],
        )}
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
      </AnimatedDivPure>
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
