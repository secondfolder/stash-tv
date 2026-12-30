/**
 * How large videos are shown: five levels, from a video's actual size up to covering the whole player.
 *
 * @see docs/video-player.md § "Zoom"
 */
export const VIDEO_ZOOM_LEVELS = [1, 2, 3, 4, 5] as const;
export type VideoZoomLevel = (typeof VIDEO_ZOOM_LEVELS)[number];

export const DEFAULT_VIDEO_ZOOM_LEVEL: VideoZoomLevel = 5;
