import videojs, { type VideoJsPlayer } from "video.js";
import StashMarkersPlugin, { type IMarker } from "stash-ui/dist/src/components/ScenePlayer/markers";
import { PROGRESS_BAR_TAP_EVENT } from "../../../hooks/useProgressBarTouch";

/** The narrowest a range is drawn, in px, so a short marker in a long scene can still be seen and pressed */
const MIN_RANGE_WIDTH = 8;

/** How far the pointer can move between pressing a marker and letting go, in px, without it being a scrub */
const MAX_PRESS_MOVEMENT = 4;

/**
 * Stash's plugin showing a scene's markers over the progress bar, with our changes to it. Stash's ScenePlayer uses
 * whichever plugin is registered as `markers`, so registering this in its place is all it takes.
 *
 * Overrides should call the method they override and adjust what it did, rather than copy it, so there's as little as
 * possible to keep in step with Stash's.
 *
 * @see docs/video-player.md § "Markers on the progress bar"
 */
class MarkersPlugin extends StashMarkersPlugin {
  /** The markers shown as ranges, as they were given, by the copy of each that's drawn (see `addRangeMarkers()`) */
  private drawnRanges = new Map<IMarker, IMarker>();
  /** How long a marker lasts that's as long as the narrowest range, in seconds, when they were last drawn */
  private minRangeLength = 0;
  /** Where the markers that play from their start when pressed do start, in seconds, by the element pressed */
  private startWhenTapped = new WeakMap<Element, number>();

  constructor(player: VideoJsPlayer) {
    super(player);
    const playerElm = player.el() as HTMLElement;
    playerElm.style.setProperty("--marker-layer-height", `${this.layerHeight}px`);
    // For markers without a layer of their own (dots)
    playerElm.style.setProperty("--marker-layer", "0");

    player.on(PROGRESS_BAR_TAP_EVENT, ({ pressed }: { pressed?: EventTarget | null }) => {
      const start = pressed instanceof Element ? this.startWhenTapped.get(pressed) : undefined;
      if (start !== undefined) this.playFrom(start);
    });

    player.ready(() => {
      const progressControl = playerElm.querySelector(".vjs-progress-control");
      if (!progressControl) return;
      const resizeObserver = new ResizeObserver(() => this.redrawRangesIfResized());
      resizeObserver.observe(progressControl);
      player.on("dispose", () => resizeObserver.disconnect());
    });
  }

  /**
   * Stash puts ranges on layers by when their markers start and end, so those drawn wider than their marker lasts
   * overlapped others. So give it each marker as ending where its range does.
   */
  override addRangeMarkers(markers: IMarker[]) {
    this.minRangeLength = this.getMinRangeLength();
    this.drawnRanges = new Map(
      markers.map((marker) => [
        typeof marker.end_seconds === "number"
          ? { ...marker, end_seconds: Math.max(marker.end_seconds, marker.seconds + this.minRangeLength) }
          : marker,
        marker,
      ]),
    );
    super.addRangeMarkers([...this.drawnRanges.keys()]);
  }

  override clearMarkers() {
    super.clearMarkers();
    this.drawnRanges.clear();
  }

  private getMinRangeLength() {
    const width = this.player.el().querySelector(".vjs-progress-control")?.clientWidth;
    // No width while it isn't rendered. They're drawn again once it is
    return width ? (MIN_RANGE_WIDTH / width) * this.player.duration() : 0;
  }

  /** How long the narrowest range is depends on the progress bar's width, and so do the layers that keep them apart */
  private redrawRangesIfResized() {
    if (this.player.isDisposed()) return;
    const minRangeLength = this.getMinRangeLength();
    if (minRangeLength === this.minRangeLength) return;
    const markers = [...this.drawnRanges.values()];
    // Otherwise they're all drawn as long as they last, which needs no change
    const longestMin = Math.max(minRangeLength, this.minRangeLength);
    if (!markers.some((marker) => (marker.end_seconds ?? Infinity) - marker.seconds < longestMin)) return;
    this.hideMarkerTooltip();
    this.removeMarkers([...this.drawnRanges.keys()]);
    this.addRangeMarkers(markers);
  }

  /**
   * Stash's ScenePlayer adds all of a scene's markers at once, dots first, but a frame after it asks to. Asking again
   * before then (when the scene's data changes) clears nothing, and both sets were added. So clear any others here.
   */
  override addDotMarkers(markers: IMarker[]) {
    this.clearMarkers();
    super.addDotMarkers(markers);
  }

  override addDotMarker(marker: IMarker) {
    super.addDotMarker(marker);
    const dot = this.markerDivs[this.markerDivs.length - 1]?.dot;
    this.keepTooltipShown(dot, marker);
    this.playFromStartWhenPressed(dot, marker);
  }

  /**
   * Leave how high the range goes to our styles, telling them which layer it's on, so they can move it. Along the bar,
   * Stash allows for margins at its ends that ours doesn't have, which put ranges up to 15px from where they should be.
   */
  protected override renderRangeMarker(
    marker: IMarker,
    ...rest: [layer: number, duration: number, seekBar: Element, parent: Element]
  ) {
    const [layer, duration] = rest;
    const alreadyRendered = this.markerDivs.length;
    super.renderRangeMarker(marker, ...rest);
    // Nothing is rendered for a marker without an end
    for (const { range } of this.markerDivs.slice(alreadyRendered)) {
      this.keepTooltipShown(range, marker, layer);
      if (this.isWidened(marker)) this.playFromStartWhenPressed(range, marker);
      range?.style.setProperty("--marker-layer", String(layer));
      range?.style.removeProperty("bottom");
      range?.style.setProperty("left", `${(marker.seconds / duration) * 100}%`);
      range?.style.setProperty(
        "width",
        `${(((marker.end_seconds ?? marker.seconds) - marker.seconds) / duration) * 100}%`,
      );
    }
  }

  /** Whether a range is drawn wider than its marker lasts */
  private isWidened(drawn: IMarker) {
    const original = this.drawnRanges.get(drawn);
    return !!original && original.end_seconds !== drawn.end_seconds;
  }

  /**
   * Pressing a marker moves the video to where on the progress bar it was pressed, which can be outside a marker that's
   * drawn wider than it lasts. So go to its start instead. Not on `click` (as Stash does for dots), which it never gets:
   * the progress bar captures the pointer to scrub. A finger's press only counts if it's a tap, once the bar says it is.
   */
  private playFromStartWhenPressed(element: HTMLElement | undefined, marker: IMarker) {
    if (!element) return;
    this.startWhenTapped.set(element, marker.seconds);
    element.addEventListener("pointerdown", (down) => {
      if (down.pointerType === "touch") return;
      const listening = new AbortController();
      const options = { capture: true, signal: listening.signal };
      window.addEventListener("pointercancel", () => listening.abort(), options);
      window.addEventListener(
        "pointerup",
        (up) => {
          listening.abort();
          if (this.player.isDisposed()) return;
          if (Math.hypot(up.clientX - down.clientX, up.clientY - down.clientY) > MAX_PRESS_MOVEMENT) return;
          this.playFrom(marker.seconds);
        },
        options,
      );
    });
  }

  private playFrom(seconds: number) {
    // Browsers can round a time down, which would be before the marker
    this.player.currentTime(Math.ceil(seconds * 1000) / 1000);
  }

  /**
   * Stash shows a marker's name on `mouseenter` and hides it on `mouseout`, which also fires when the mouse moves between
   * the marker's hitboxes (its pseudo-elements), without another `mouseenter`. `mouseover` does fire again then.
   */
  private keepTooltipShown(element: HTMLElement | undefined, marker: IMarker, layer?: number) {
    element?.addEventListener("mouseover", () => {
      this.showMarkerTooltip(marker.title, layer);
      element.toggleAttribute("marker-tooltip-shown", true);
    });
  }
}

// Video.js warns about registering a plugin over another
StashMarkersPlugin.deregisterPlugin("markers");
videojs.registerPlugin("markers", MarkersPlugin);

export default MarkersPlugin;
