/** The shapes of `sources.json` and `media-facts.json`. See docs/website.md § "The demo library". */

export interface Source {
  title: string;
  year: number;
  author: string;
  /** Its page on Wikimedia Commons, credited with it */
  page: string;
  /** The file downloaded */
  url: string;
  /** The downloaded file's, checked by the build */
  sha256: string;
  licence: string;
  licenceUrl: string;
}

/** How a clip is framed: the film as it is, or cropped from its middle (or `cropX` across it) */
export type ClipShape = "landscape" | "portrait" | "square";

export interface Clip {
  /** The scene's id in the demo */
  id: string;
  source: string;
  /** Where in the film it starts, in seconds */
  start: number;
  /** Its length, in seconds */
  duration: number;
  shape: ClipShape;
  /** Where across the film a portrait or square crop is, from 0 (left) to 1 (right). Default 0.5. */
  cropX?: number;
}

export interface Sources {
  sources: Record<string, Source>;
  clips: Clip[];
}

/** What the build found out about a clip's video file, as a Stash scan would */
export interface MediaFacts {
  size: number;
  oshash: string;
  duration: number;
  width: number;
  height: number;
  frameRate: number;
  bitRate: number;
  videoCodec: string;
  audioCodec: string;
}

/** Each clip's facts, by its id */
export type MediaFactsFile = Record<string, MediaFacts>;
