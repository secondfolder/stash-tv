import * as GQL from "stash-ui/dist/src/core/generated-graphql";

/**
 * The headings the filter editor puts a filter's fields under, by filter mode, each listing its fields' criterion types
 * in the order shown. Stash lists them alphabetically in one long list; grouped, a field's easier to find by what it's
 * about. A field a newer Stash adds that isn't listed here goes under "Other" rather than being left out.
 *
 * @see docs/channels.md § "Editing a channel's filter"
 */
export const FIELD_GROUPS: Partial<Record<GQL.FilterMode, { title: string; types: string[] }[]>> = {
  [GQL.FilterMode.Scenes]: [
    {
      title: "Scene",
      types: [
        "title",
        "code",
        "details",
        "director",
        "date",
        "production_date",
        "url",
        "rating100",
        "organized",
        "o_counter",
        "groups",
        "galleries",
        "has_markers",
        "interactive",
        "interactive_speed",
        "captions",
      ],
    },
    {
      title: "Performers, tags & studios",
      types: [
        "performers",
        "performer_count",
        "performer_age",
        "performer_favorite",
        "performer_tags",
        "tags",
        "tag_count",
        "studios",
      ],
    },
    {
      title: "File",
      types: [
        "path",
        "folder",
        "resolution",
        "orientation",
        "duration",
        "framerate",
        "bitrate",
        "video_codec",
        "audio_codec",
        "file_count",
        "oshash",
        "checksum",
        "phash_distance",
        "duplicated",
      ],
    },
    { title: "Playback", types: ["play_count", "play_duration", "resume_time", "last_played_at"] },
    {
      title: "Metadata",
      types: ["stash_id_endpoint", "stash_id_count", "is_missing", "created_at", "updated_at", "custom_fields"],
    },
  ],
  [GQL.FilterMode.SceneMarkers]: [
    { title: "Marker", types: ["tags", "performers", "duration", "created_at", "updated_at"] },
    { title: "Scene", types: ["scenes", "scene_tags", "scene_date", "scene_created_at", "scene_updated_at"] },
  ],
};

/** The groups of the mode's fields, each field given by its criterion type, with any not grouped above under "Other" */
export function groupFields(mode: GQL.FilterMode, types: string[]): { title: string; types: string[] }[] {
  const available = new Set(types);
  const groups = (FIELD_GROUPS[mode] ?? [])
    .map((group) => ({ ...group, types: group.types.filter((type) => available.has(type)) }))
    .filter((group) => group.types.length);
  const grouped = new Set(groups.flatMap((group) => group.types));
  const others = types.filter((type) => !grouped.has(type));
  return others.length ? [...groups, { title: "Other", types: others }] : groups;
}
