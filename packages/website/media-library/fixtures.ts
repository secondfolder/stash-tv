/// <reference types="vite/client" />
import type {
  Fixtures,
  MarkerRecord,
  PerformerRecord,
  SavedFilterRecord,
  SceneRecord,
  StudioRecord,
  TagRecord,
} from "mock-stash/src/browser";
import { PLUGIN_NAMESPACE, TV_CONFIG_STORAGE_KEY, TV_CONFIG_VERSION } from "tv-ui/src/base/constants";
import { defaultSceneInfoLayout } from "tv-ui/src/components/slide/SceneInfo/default-layout";
import type { SceneInfoLayout } from "tv-ui/src/components/slide/SceneInfo/scene-info-config";
import sourcesFile from "./sources.json";
import type { MediaFacts, MediaFactsFile, Source, Sources } from "./types";

/**
 * The demo's library: the records the in-page mock-stash starts each visitor with. The clips themselves are in
 * `sources.json`, by the same ids, and their media facts come from `build/media-facts.json`, made by
 * `scripts/build-media.ts`.
 *
 * The titles, performers, studios and tags are made up for the demo. They're kept as a real Stash would have them (an
 * oshash for each file, a play count matching its history, `""` for text that isn't set), so `seedRealStash()` could
 * seed them into a real Stash to check them.
 *
 * Kept free of Node APIs: the demo's page builds them.
 *
 * @see docs/website.md § "The demo library"
 */

// Empty until `yarn website:media` has run: `demoFixtures()` says so
const factsFiles = import.meta.glob<MediaFactsFile>("./build/media-facts.json", { eager: true, import: "default" });

const CREATED_AT = "2026-12-01T00:00:00Z";

/** What's needed for each scene, by its clip's id */
interface SceneSpec {
  title: string;
  details: string;
  date: string;
  studio: string;
  tags: string[];
  performers: string[];
  rating?: number;
  /** When it was played, newest last */
  plays?: string[];
  os?: string[];
  markers?: { title: string; seconds: number; tag: string; tags?: string[] }[];
}

const STUDIOS: Omit<StudioRecord, "created_at" | "updated_at">[] = [
  { id: "studio-collective", name: "Open Movie Collective", url: "", parent_studio_id: null },
  { id: "studio-meadowbrook", name: "Meadowbrook Animation", url: "", parent_studio_id: "studio-collective" },
  { id: "studio-ember-gate", name: "Ember Gate Films", url: "", parent_studio_id: "studio-collective" },
  { id: "studio-canalside", name: "Canalside Pictures", url: "", parent_studio_id: null },
  { id: "studio-orange-machine", name: "Orange Machine", url: "", parent_studio_id: null },
  { id: "studio-highland", name: "Highland Spirit Studio", url: "", parent_studio_id: "studio-collective" },
  { id: "studio-roadside", name: "Roadside Llama", url: "", parent_studio_id: null },
  { id: "studio-toadstool", name: "Toadstool Pictures", url: "", parent_studio_id: null },
];

const PERFORMERS: Pick<PerformerRecord, "id" | "name" | "gender" | "country" | "birthdate">[] = [
  { id: "performer-juniper", name: "Juniper Vale", gender: "FEMALE", country: "NZ", birthdate: "1994-05-02" },
  { id: "performer-otis", name: "Otis Bramble", gender: "MALE", country: "GB", birthdate: "1988-11-19" },
  { id: "performer-wren", name: "Wren Hollow", gender: "FEMALE", country: "IE", birthdate: "1997-02-14" },
  { id: "performer-fennick", name: "Fennick Rowe", gender: "MALE", country: "CA", birthdate: "1991-08-30" },
  { id: "performer-marisol", name: "Marisol Quill", gender: "FEMALE", country: "ES", birthdate: "1993-03-07" },
  { id: "performer-tobias", name: "Tobias Fern", gender: "MALE", country: "NL", birthdate: "1985-12-01" },
  { id: "performer-isla", name: "Isla Marrow", gender: "FEMALE", country: "AU", birthdate: "1999-07-21" },
  { id: "performer-caspian", name: "Caspian Thorne", gender: "MALE", country: "US", birthdate: "1990-01-25" },
  { id: "performer-nell", name: "Nell Ashby", gender: "FEMALE", country: "GB", birthdate: "1996-10-09" },
  { id: "performer-rafe", name: "Rafe Linden", gender: "MALE", country: "DE", birthdate: "1987-04-16" },
];

/** Tags, with the tags under them */
const TAG_TREE: Record<string, string[]> = {
  Setting: ["Forest", "Snow", "City", "Mountains", "Desert", "Indoors", "Meadow"],
  "Time of day": ["Morning", "Sunset", "Night"],
  Mood: ["Comedy", "Calm", "Adventure", "Mystery"],
  Animals: [],
  Dragon: [],
  Flying: [],
  Friendship: [],
  "Sci-fi": [],
  Surreal: [],
  "Close-up": [],
  "Wide shot": [],
};

const tagId = (name: string) => `tag-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

const SCENES: Record<string, SceneSpec> = {
  "scene-1": {
    title: "Morning in the Meadow",
    date: "2008-04-10",
    studio: "studio-meadowbrook",
    details: "A big, gentle rabbit wakes up, stretches and steps out into a bright spring morning.",
    tags: ["Meadow", "Morning", "Animals", "Calm", "Wide shot"],
    performers: ["performer-otis"],
    rating: 80,
    plays: ["2026-12-05T08:30:00Z", "2026-12-09T19:10:00Z"],
    os: ["2026-12-09T19:12:00Z"],
    markers: [
      { title: "Waking up", seconds: 4, tag: "Morning" },
      { title: "Butterfly", seconds: 30, tag: "Animals", tags: ["Close-up"] },
    ],
  },
  "scene-2": {
    title: "Three Troublemakers",
    date: "2008-04-10",
    studio: "studio-meadowbrook",
    details: "A squirrel, a chinchilla and a flying squirrel plot their next prank from behind a tree.",
    tags: ["Meadow", "Animals", "Comedy", "Close-up"],
    performers: ["performer-caspian", "performer-tobias"],
    rating: 60,
    markers: [{ title: "The plan", seconds: 12, tag: "Comedy" }],
  },
  "scene-3": {
    title: "Workshop in the Woods",
    date: "2008-04-11",
    studio: "studio-meadowbrook",
    details: "Deep in the forest, someone is very busy building something with vines and sticks.",
    tags: ["Forest", "Animals", "Adventure"],
    performers: ["performer-otis"],
    plays: ["2026-12-07T21:00:00Z"],
    markers: [
      { title: "Gathering supplies", seconds: 8, tag: "Forest" },
      { title: "Testing it out", seconds: 36, tag: "Comedy" },
    ],
  },
  "scene-4": {
    title: "Gliding",
    date: "2008-04-12",
    studio: "studio-meadowbrook",
    details: "A flying squirrel spreads its arms and drifts between the trees.",
    tags: ["Forest", "Flying", "Animals", "Adventure"],
    performers: ["performer-tobias"],
    rating: 100,
    plays: ["2026-12-02T10:00:00Z", "2026-12-04T10:00:00Z", "2026-12-11T22:00:00Z"],
    os: ["2026-12-04T10:01:00Z", "2026-12-11T22:02:00Z"],
    markers: [
      { title: "Take-off", seconds: 6, tag: "Flying" },
      { title: "Landing", seconds: 30, tag: "Comedy" },
    ],
  },
  "scene-5": {
    title: "Apple Toss",
    date: "2008-04-12",
    studio: "studio-meadowbrook",
    details: "Fruit goes flying in the meadow, and not everyone is amused.",
    tags: ["Meadow", "Comedy", "Animals"],
    performers: ["performer-caspian", "performer-otis"],
  },
  "scene-6": {
    title: "Snowbound",
    date: "2010-09-27",
    studio: "studio-ember-gate",
    details: "A lone traveller climbs through a snowstorm high in the mountains.",
    tags: ["Snow", "Mountains", "Adventure", "Wide shot"],
    performers: ["performer-juniper"],
    rating: 80,
    markers: [{ title: "Into the storm", seconds: 5, tag: "Snow" }],
  },
  "scene-7": {
    title: "Rooftop Friend",
    date: "2010-09-27",
    studio: "studio-ember-gate",
    details: "Over the rooftops of a sun-baked town, a girl finds an unexpected companion.",
    tags: ["City", "Dragon", "Friendship"],
    performers: ["performer-juniper"],
    plays: ["2026-12-03T18:00:00Z"],
    markers: [{ title: "First meeting", seconds: 20, tag: "Friendship", tags: ["Dragon"] }],
  },
  "scene-8": {
    title: "Sunset Flight",
    date: "2010-09-28",
    studio: "studio-ember-gate",
    details: "A young dragon learns to fly against a burning orange sky.",
    tags: ["Sunset", "Dragon", "Flying", "Calm", "Wide shot"],
    performers: ["performer-juniper"],
    rating: 100,
    plays: ["2026-12-06T17:45:00Z", "2026-12-10T17:50:00Z"],
    os: ["2026-12-10T17:52:00Z"],
    markers: [
      { title: "First flight", seconds: 10, tag: "Flying" },
      { title: "Golden hour", seconds: 28, tag: "Sunset" },
    ],
  },
  "scene-9": {
    title: "Bamboo Path",
    date: "2010-09-28",
    studio: "studio-ember-gate",
    details: "A long walk through a bright green bamboo forest.",
    tags: ["Forest", "Calm", "Adventure"],
    performers: ["performer-juniper"],
  },
  "scene-10": {
    title: "Across the Snow",
    date: "2010-09-29",
    studio: "studio-ember-gate",
    details: "Footprints in fresh snow lead towards a distant peak.",
    tags: ["Snow", "Mountains", "Calm"],
    performers: ["performer-juniper", "performer-rafe"],
    rating: 60,
  },
  "scene-11": {
    title: "Bridge Goodbye",
    date: "2012-09-26",
    studio: "studio-canalside",
    details: "Two people argue on a bridge over a canal, and one walks away.",
    tags: ["City", "Morning", "Sci-fi"],
    performers: ["performer-marisol", "performer-fennick"],
    markers: [{ title: "On the bridge", seconds: 3, tag: "City" }],
  },
  "scene-12": {
    title: "Old Friends",
    date: "2012-09-26",
    studio: "studio-canalside",
    details: "A crew of scientists gathers in a cluttered living room to make a plan.",
    tags: ["Indoors", "Sci-fi", "Friendship"],
    performers: ["performer-fennick", "performer-rafe", "performer-nell"],
    rating: 40,
  },
  "scene-13": {
    title: "Canal Walk",
    date: "2012-09-27",
    studio: "studio-canalside",
    details: "A walk along the canals of an old city, with something strange around the corner.",
    tags: ["City", "Sci-fi", "Mystery"],
    performers: ["performer-fennick"],
    plays: ["2026-12-08T12:00:00Z"],
  },
  "scene-14": {
    title: "Wire World",
    date: "2006-05-18",
    studio: "studio-orange-machine",
    details: "A dizzying trip through a machine made of cables, switches and light.",
    tags: ["Surreal", "Mystery", "Indoors"],
    performers: ["performer-rafe", "performer-wren"],
    markers: [{ title: "The cables", seconds: 15, tag: "Surreal" }],
  },
  "scene-15": {
    title: "Green Rooms",
    date: "2006-05-18",
    studio: "studio-orange-machine",
    details: "Two travellers argue in a curved green corridor that seems to go on for ever.",
    tags: ["Surreal", "Indoors", "Close-up"],
    performers: ["performer-rafe", "performer-wren"],
    rating: 60,
  },
  "scene-16": {
    title: "Mountain Morning",
    date: "2019-04-04",
    studio: "studio-highland",
    details: "A shepherd girl and her dog look out over a valley full of mist.",
    tags: ["Mountains", "Morning", "Animals", "Friendship"],
    performers: ["performer-isla"],
    rating: 80,
    plays: ["2026-12-01T07:00:00Z"],
    markers: [{ title: "The view", seconds: 14, tag: "Mountains", tags: ["Wide shot"] }],
  },
  "scene-17": {
    title: "Spirit Lights",
    date: "2019-04-04",
    studio: "studio-highland",
    details: "Glowing lights drift through a dark forest.",
    tags: ["Forest", "Night", "Mystery"],
    performers: ["performer-isla"],
    markers: [{ title: "The glow", seconds: 18, tag: "Night" }],
  },
  "scene-18": {
    title: "The Thaw",
    date: "2019-04-05",
    studio: "studio-highland",
    details: "Winter gives way, and the hills turn green.",
    tags: ["Mountains", "Calm", "Wide shot"],
    performers: [],
    rating: 100,
    plays: ["2026-12-05T06:30:00Z", "2026-12-12T06:30:00Z"],
  },
  "scene-19": {
    title: "Llama Drama",
    date: "2013-11-30",
    studio: "studio-roadside",
    details: "A llama tries, again and again, to cross a very empty road.",
    tags: ["Desert", "Animals", "Comedy", "Wide shot"],
    performers: ["performer-nell"],
    rating: 100,
    plays: ["2026-12-02T20:00:00Z", "2026-12-03T20:00:00Z", "2026-12-04T20:00:00Z", "2026-12-12T20:00:00Z"],
    os: ["2026-12-03T20:01:00Z"],
    markers: [
      { title: "The road", seconds: 6, tag: "Desert" },
      { title: "Zap", seconds: 30, tag: "Comedy" },
      { title: "One more try", seconds: 50, tag: "Comedy" },
    ],
  },
  "scene-20": {
    title: "Crossing",
    date: "2013-11-30",
    studio: "studio-roadside",
    details: "The same road, the same llama, a little closer.",
    tags: ["Desert", "Animals", "Close-up"],
    performers: ["performer-nell"],
  },
  "scene-21": {
    title: "Into the Woods",
    date: "2021-10-29",
    studio: "studio-toadstool",
    details: "A group of teenagers heads into the forest for a weekend of camping.",
    tags: ["Forest", "Friendship", "Comedy", "Wide shot"],
    performers: ["performer-marisol", "performer-caspian", "performer-wren"],
    rating: 80,
    markers: [{ title: "Arriving", seconds: 4, tag: "Forest" }],
  },
  "scene-22": {
    title: "Mushroom Patch",
    date: "2021-10-29",
    studio: "studio-toadstool",
    details: "Tiny mushroom folk watch the campers from the undergrowth.",
    tags: ["Forest", "Mystery", "Close-up"],
    performers: ["performer-marisol"],
    plays: ["2026-12-09T23:00:00Z"],
    markers: [{ title: "Who's there?", seconds: 10, tag: "Mystery" }],
  },
  "scene-23": {
    title: "Night Camp",
    date: "2021-10-30",
    studio: "studio-toadstool",
    details: "Night falls on the campsite, and the woods get noisy.",
    tags: ["Forest", "Night", "Mystery"],
    performers: ["performer-wren", "performer-marisol"],
    rating: 40,
  },
};

/** The clips' ids: the scenes, in `sources.json`'s order */
export const DEMO_SCENE_IDS = Object.keys(SCENES);

const sources = sourcesFile as Sources;

/**
 * The credit a clip's film is owed, which its scene's details end with. Creative Commons' licences ask for the title,
 * author, licence and source with each use, so it's in the scene info panel with the clip, not only on the credits page:
 * this in its details, and links to the film's page and its licence in its URLs (which the demo's layout shows, see
 * `DEMO_SCENE_INFO_LAYOUT`).
 */
export function clipCredit(source: Source): string {
  return `Clip from ${source.title} (${source.year}) by ${source.author}, under ${source.licence}.`;
}

/** The scene info panel's default layout, with each scene's URLs under its details: the links its credit needs */
export const DEMO_SCENE_INFO_LAYOUT: SceneInfoLayout = [
  ...defaultSceneInfoLayout,
  [{ field: "spacer", id: "demo-credit", options: { size: "small" } }],
  ["urls"],
];

/** The film a clip is from */
function sourceOf(sceneId: string): Source {
  const clip = sources.clips.find((candidate) => candidate.id === sceneId);
  if (!clip) throw new Error(`sources.json has no clip ${sceneId}`);
  return sources.sources[clip.source];
}

function sceneRecord(id: string, spec: SceneSpec, facts: MediaFacts, studioName: string): SceneRecord {
  const source = sourceOf(id);
  const plays = spec.plays ?? [];
  const basename = `${spec.title}.mp4`;
  return {
    id,
    title: spec.title,
    code: "",
    details: `${spec.details}\n\n${clipCredit(source)}`,
    director: "",
    urls: [source.page, source.licenceUrl],
    date: spec.date,
    rating100: spec.rating ?? null,
    organized: true,
    interactive: false,
    interactive_speed: null,
    created_at: CREATED_AT,
    updated_at: CREATED_AT,
    last_played_at: plays.at(-1) ?? null,
    resume_time: 0,
    play_duration: plays.length * facts.duration,
    play_count: plays.length,
    play_history: plays,
    o_history: spec.os ?? [],
    files: [
      {
        id: `${id}-file-1`,
        path: `/videos/${studioName}/${basename}`,
        basename,
        parent_folder_id: `folder-${spec.studio}`,
        size: facts.size,
        mod_time: CREATED_AT,
        duration: facts.duration,
        video_codec: facts.videoCodec,
        audio_codec: facts.audioCodec,
        format: "mp4",
        width: facts.width,
        height: facts.height,
        frame_rate: facts.frameRate,
        bit_rate: facts.bitRate,
        fingerprints: [{ type: "oshash", value: facts.oshash }],
        created_at: CREATED_AT,
        updated_at: CREATED_AT,
      },
    ],
    studio_id: spec.studio,
    tag_ids: spec.tags.map(tagId),
    performer_ids: spec.performers,
  };
}

/** A saved filter's criterion for tags or studios, as Stash's UI saves it */
const hierarchical = (items: { id: string; label: string }[], depth = -1) => ({
  value: { items, excluded: [], depth },
  modifier: "INCLUDES",
});

function savedFilters(): SavedFilterRecord[] {
  const scenes = (
    id: string,
    name: string,
    find: Partial<SavedFilterRecord["find_filter"]>,
    objectFilter: Record<string, unknown> = {},
  ) => ({
    id,
    mode: "SCENES" as const,
    name,
    find_filter: { q: "", page: null, per_page: null, sort: "date", direction: "DESC" as const, ...find },
    object_filter: objectFilter,
    ui_options: null,
  });
  const markers = (id: string, name: string, objectFilter: Record<string, unknown> = {}) => ({
    id,
    mode: "SCENE_MARKERS" as const,
    name,
    find_filter: { q: "", page: null, per_page: null, sort: "scene_id", direction: "ASC" as const },
    object_filter: objectFilter,
    ui_options: null,
  });
  return [
    scenes("1", "All scenes", {}),
    scenes(
      "2",
      "Portrait clips",
      { sort: "random_4281" },
      { orientation: { value: ["Portrait"], modifier: "INCLUDES" } },
    ),
    scenes(
      "3",
      "In the forest",
      { sort: "title", direction: "ASC" },
      { tags: hierarchical([{ id: tagId("Forest"), label: "Forest" }]) },
    ),
    scenes(
      "4",
      "Top rated",
      { sort: "rating", direction: "DESC" },
      { rating100: { value: { value: 80 }, modifier: "GREATER_THAN" } },
    ),
    scenes(
      "5",
      "Open Movie Collective",
      { sort: "date", direction: "ASC" },
      { studios: hierarchical([{ id: "studio-collective", label: "Open Movie Collective" }]) },
    ),
    markers("6", "All markers"),
    markers("7", "Flying moments", { tags: hierarchical([{ id: tagId("Flying"), label: "Flying" }]) }),
  ];
}

/**
 * The channels a visitor starts with, so the first screen shows off channels: Stash TV's config, as the plugin saves
 * it in Stash (see docs/channels.md § "Data model")
 */
function pluginConfig(): Fixtures["pluginConfig"] {
  const channels = [
    { id: "demo-all-scenes", sources: [{ type: "all", entityType: "scene" }] },
    { id: "demo-portrait", sources: [{ type: "stash-saved-filter", savedFilterId: "2" }] },
    { id: "demo-forest", sources: [{ type: "stash-saved-filter", savedFilterId: "3" }] },
    { id: "demo-top-rated", sources: [{ type: "stash-saved-filter", savedFilterId: "4" }] },
    { id: "demo-flying", sources: [{ type: "stash-saved-filter", savedFilterId: "7" }] },
    {
      id: "demo-picks",
      sources: [
        {
          type: "item-list",
          entityType: "scene",
          name: "Staff picks",
          ids: ["scene-19", "scene-8", "scene-4", "scene-16"],
        },
      ],
    },
  ];
  return {
    [PLUGIN_NAMESPACE]: {
      [TV_CONFIG_STORAGE_KEY]: JSON.stringify({
        state: { channels, sceneInfoLayout: DEMO_SCENE_INFO_LAYOUT },
        version: TV_CONFIG_VERSION,
      }),
    },
  };
}

/** The demo's fixtures, given each clip's media facts (by default, from `build/media-facts.json`) */
export function demoFixtures(mediaFacts: MediaFactsFile | undefined = Object.values(factsFiles)[0]): Fixtures {
  if (!mediaFacts) throw new Error("The demo library's media hasn't been built: run `yarn website:media`");

  const studioNames = new Map(STUDIOS.map((studio) => [studio.id, studio.name]));
  const scenes = Object.entries(SCENES).map(([id, spec]) => {
    const facts = mediaFacts[id];
    if (!facts) throw new Error(`media-facts.json has no ${id}: run \`yarn website:media\``);
    return sceneRecord(id, spec, facts, studioNames.get(spec.studio)!);
  });

  let markerCount = 0;
  const markers: MarkerRecord[] = Object.entries(SCENES).flatMap(([sceneId, spec]) =>
    (spec.markers ?? []).map((marker) => ({
      id: `marker-${++markerCount}`,
      scene_id: sceneId,
      title: marker.title,
      seconds: marker.seconds,
      end_seconds: null,
      primary_tag_id: tagId(marker.tag),
      tag_ids: (marker.tags ?? []).map(tagId),
      created_at: CREATED_AT,
      updated_at: CREATED_AT,
    })),
  );

  const tags: TagRecord[] = Object.entries(TAG_TREE).flatMap(([parent, children]) => [
    {
      id: tagId(parent),
      name: parent,
      aliases: [],
      parent_ids: [],
      child_ids: children.map(tagId),
      created_at: CREATED_AT,
      updated_at: CREATED_AT,
    },
    ...children.map((child) => ({
      id: tagId(child),
      name: child,
      aliases: [],
      parent_ids: [tagId(parent)],
      child_ids: [],
      created_at: CREATED_AT,
      updated_at: CREATED_AT,
    })),
  ]);

  const performers: PerformerRecord[] = PERFORMERS.map((performer) => ({
    ...performer,
    disambiguation: "",
    ethnicity: "",
    created_at: CREATED_AT,
    updated_at: CREATED_AT,
  }));

  const studios: StudioRecord[] = STUDIOS.map((studio) => ({
    ...studio,
    created_at: CREATED_AT,
    updated_at: CREATED_AT,
  }));
  const filters = savedFilters();

  return {
    scenes,
    markers,
    tags,
    performers,
    studios,
    savedFilters: filters,
    pluginConfig: pluginConfig(),
    uiConfig: {
      defaultFilters: { scenes: filters[0] },
      // Stash's player would otherwise load Google's Cast script from gstatic.com for every video
      enableChromecast: false,
    },
  };
}
