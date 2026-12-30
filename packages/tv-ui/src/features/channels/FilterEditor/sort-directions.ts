import { SortDirectionEnum } from "stash-ui/dist/src/core/generated-graphql";

/**
 * What kind of value each of Stash's sort fields sorts by (its `sortByOptions` values, for every mode a channel can
 * show), so its direction can be put in its terms: "A → Z" rather than "Ascending". `null`: none that says more than
 * ascending or descending (e.g. perceptual similarity, which groups alike scenes), or none at all (random).
 *
 * @see docs/channels.md § "Editing a channel's filter"
 */
export const SORT_KINDS: Record<string, SortKind | null> = {
  title: "text",
  path: "text",
  studio: "text",
  code: "text",

  date: "date",
  production_date: "date",
  last_played_at: "date",
  last_o_at: "date",
  file_mod_time: "date",
  created_at: "date",
  updated_at: "date",
  scenes_updated_at: "date",

  file_count: "number",
  duration: "number",
  framerate: "number",
  resolution: "number",
  bitrate: "number",
  filesize: "number",
  resume_time: "number",
  play_duration: "number",
  play_count: "number",
  interactive_speed: "number",
  performer_age: "number",
  performer_count: "number",
  tag_count: "number",
  rating: "number",
  o_counter: "number",
  group_scene_number: "number",
  seconds: "number",
  scene_id: "number",

  organized: "yes-no",
  interactive: "yes-no",

  perceptual_similarity: null,
  random: null,
};

export type SortKind = "text" | "date" | "number" | "yes-no";

/** Each direction's words, in the order they're offered (the one most often wanted first) */
const DIRECTIONS: Record<SortKind, { direction: SortDirectionEnum; label: string }[]> = {
  text: [
    { direction: SortDirectionEnum.Asc, label: "A → Z" },
    { direction: SortDirectionEnum.Desc, label: "Z → A" },
  ],
  date: [
    { direction: SortDirectionEnum.Desc, label: "Newest first" },
    { direction: SortDirectionEnum.Asc, label: "Oldest first" },
  ],
  number: [
    { direction: SortDirectionEnum.Desc, label: "Highest first" },
    { direction: SortDirectionEnum.Asc, label: "Lowest first" },
  ],
  "yes-no": [
    { direction: SortDirectionEnum.Desc, label: "Yes first" },
    { direction: SortDirectionEnum.Asc, label: "No first" },
  ],
};

/**
 * The directions to offer for sorting by `sortBy`, each in that field's terms where it has some (otherwise in the
 * generic words given), or none if the direction makes no difference (random)
 */
export function sortDirections(sortBy: string, generic: { ascending: string; descending: string }) {
  if (sortBy === "random" || sortBy.startsWith("random_")) return [];
  const kind = SORT_KINDS[sortBy];
  return kind
    ? DIRECTIONS[kind]
    : [
        { direction: SortDirectionEnum.Asc, label: generic.ascending },
        { direction: SortDirectionEnum.Desc, label: generic.descending },
      ];
}
