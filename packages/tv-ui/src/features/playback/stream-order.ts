import type * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { getStreamSize } from "./LoadingFeedback/lower-quality";
import { getStreamWork } from "./LoadingFeedback/stream-work";
import { parseStreamLabel, type StashVideoSource } from "./ScenePlayer/video.js/source-selector-access";
import { getSharpestUseful } from "./screen-size";

type File = Pick<GQL.VideoFileDataFragment, "width" | "height" | "video_codec">;

/**
 * Puts the streams in the order to try them in: as Stash has them, but of those it'd re-encode to the same format,
 * ones sharper than the screen can show come last. Stash's player goes on to the next when one won't play, and would
 * otherwise have a 4K video converted at 4K for a phone.
 *
 * @see docs/video-player.md § "Streams and the screen's size"
 */
export function orderStreamsForScreen<T extends StashVideoSource>(sources: T[], file: File | undefined): T[] {
  if (!file) return sources;
  const streams = sources.map((source) => {
    const stream = parseStreamLabel(source.label ?? "", { originalVideoHeight: file.height });
    const isReencoded = getStreamWork(stream, file) === "re-encode";
    return { source, format: stream.format, size: isReencoded ? getStreamSize(stream, file) : undefined };
  });
  const sharpest = getSharpestUseful(
    streams.flatMap(({ size }) => size ?? []),
    file,
  );
  const isTooSharp = ({ size }: (typeof streams)[number]) => size !== undefined && size > sharpest;
  return [...Map.groupBy(streams, ({ format }) => format).values()].flatMap((sameFormat) =>
    [...sameFormat.filter((stream) => !isTooSharp(stream)), ...sameFormat.filter(isTooSharp)].map(
      ({ source }) => source,
    ),
  );
}
