import videojs, { type VideoJsPlayer } from "video.js";
import StashMarkersPlugin, { type IMarker } from "stash-ui/dist/src/components/ScenePlayer/markers";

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
  constructor(player: VideoJsPlayer) {
    super(player);
    const playerElm = player.el() as HTMLElement;
    playerElm.style.setProperty("--marker-layer-height", `${this.layerHeight}px`);
    // For markers without a layer of their own (dots)
    playerElm.style.setProperty("--marker-layer", "0");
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
    this.keepTooltipShown(this.markerDivs[this.markerDivs.length - 1]?.dot, marker);
  }

  /**
   * Leave how high the range goes to our styles, telling them which layer it's on, so they can move it. Along the bar,
   * Stash allows for margins at its ends that ours doesn't have, which put ranges up to 15px from where they should be.
   */
  protected override renderRangeMarker(marker: IMarker, ...rest: [layer: number, duration: number, seekBar: Element, parent: Element]) {
    const [layer, duration] = rest;
    const alreadyRendered = this.markerDivs.length;
    super.renderRangeMarker(marker, ...rest);
    // Nothing is rendered for a marker without an end
    for (const { range } of this.markerDivs.slice(alreadyRendered)) {
      this.keepTooltipShown(range, marker, layer);
      range?.style.setProperty("--marker-layer", String(layer));
      range?.style.removeProperty("bottom");
      range?.style.setProperty("left", `${(marker.seconds / duration) * 100}%`);
      range?.style.setProperty("width", `${(((marker.end_seconds ?? marker.seconds) - marker.seconds) / duration) * 100}%`);
    }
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
