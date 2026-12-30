import React, { type ReactNode, useEffect, useRef, useState } from "react";
import cx from "classnames";
import { Building, Film, Funnel, GeoAltFill, HeartFill, PersonFill, Search, TagFill, XLg } from "react-bootstrap-icons";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import TextUtils from "stash-ui/dist/src/utils/text";
import TvChannelOutlineIcon from "../../assets/tv-channel-outline.svg?react";
import { CommandPalette, type CommandPaletteItem } from "../CommandPalette";
import { useGlobalState } from "../../base/globalState";
import { useTvConfig } from "../../config/tvConfig";
import {
  setActiveChannel,
  showTemporarySource,
  useMediaItemFilters,
} from "../../features/channels/useMediaItemFilters";
import { onShortcut } from "../../helpers/shortcut-actions/input";
import { useFeedback } from "../FeedbackOverlay";
import {
  channelForTarget,
  getChannelName,
  getChannelSourceInfo,
  getFiltersNotChannels,
  getSourceTargetKey,
  type ChannelConfig,
  type ChannelSource,
  type TemporaryFilter,
} from "../../features/channels/channel-config";
import { findChannel } from "../../features/channels/channel-lists";
import {
  getFilterEntityType,
  inRandomOrder,
  makeEntityFilter,
  makeSearchFilter,
} from "../../features/channels/temporary-filter";
import { useSearchResults } from "./useSearchResults";
import { findTypedWords, rankMatches, type RankedFields } from "./rank-matches";
import { addRecentSearch, getRecentSearchKey, type RecentSearch } from "./search-history";
import { useShallow } from "zustand/react/shallow";
import "./SearchPalette.scss";

/** How many results are listed under the two searches for the text, the best matches */
const MAX_RESULTS = 15;

/** How many of them can be scenes, as there are so many more scenes than anything else */
const MAX_SCENES = 5;

/**
 * The search palette: typing into it suggests a search for the text itself (for scenes or markers), and the channels,
 * filters that aren't channels yet, performers, tags, studios and scenes it matches, in one list with the best matches
 * first. Picking one shows it in the feed, in a temporary channel (the one already showing it, or a new one, in random
 * order for a performer, tag or studio), except a channel, which the feed switches to. Enter picks the first, searching
 * scenes for the text. Until something's typed it lists the last things picked, to pick again. Opened by the search action button, or the `search` shortcut (`/`).
 *
 * @see docs/search.md
 */
export function SearchPalette() {
  const { searchOpen, set: setGlobalState } = useGlobalState(
    useShallow((state) => ({
      searchOpen: state.searchOpen,
      set: state.set,
    })),
  );
  const [query, setQuery] = useState("");

  useEffect(
    () =>
      onShortcut("press", (trigger) => {
        if (!trigger.match(["search"])) return;
        // So the key isn't typed into the palette's field once it has focus (and Firefox's quick find doesn't open on `/`)
        trigger.preventDefault();
        setGlobalState("searchOpen", true);
      }),
    [setGlobalState],
  );

  const close = () => {
    setGlobalState("searchOpen", false);
    // It's empty the next time it's opened
    setQuery("");
  };

  const results = useSearchResults(query);
  const { searches, matches } = useSearchItems(query, results, close);
  const recentSearches = useRecentSearchItems(close);
  // Not as it closes, which empties it
  const showRecent = searchOpen && !query.trim();
  const nothingFound = !results.loading && !!query.trim() && !matches.length;

  return (
    <CommandPalette
      show={searchOpen}
      onClose={close}
      label="Search"
      placeholder="Search scenes, markers, performers, tags…"
      className="SearchPalette"
      query={query}
      onQueryChange={setQuery}
      inputPrefix={<Search aria-hidden />}
      actions={
        query ? [{ label: "Clear", icon: <XLg aria-hidden />, onClick: () => setQuery(""), focusInput: true }] : []
      }
      pinnedItems={searches}
      items={showRecent ? recentSearches : matches}
      itemsHeading={showRecent ? "Recent searches" : undefined}
      itemsHeadingAction={{
        label: "Clear",
        onClick: () => useTvConfig.getState().setToDefault("recentSearches"),
        focusInput: true,
      }}
      loading={results.loading}
      status={
        results.errors.length ? (
          <span className="text-danger">Couldn't search: {results.errors[0].message}</span>
        ) : nothingFound ? (
          <span className="text-muted text-center">
            {results.noMarkers
              ? "No channels, filters, performers, tags, studios, scenes or markers match."
              : "No channels, filters, performers, tags, studios or scenes match."}
          </span>
        ) : null
      }
    />
  );
}

/** A text with each word typed that's in it in bold */
function withMatch(text: string, query: string): ReactNode {
  const parts: ReactNode[] = [];
  let end = 0;
  for (const range of findTypedWords(text, query)) {
    parts.push(
      text.slice(end, range.start),
      <strong key={range.start} className="search-match">
        {text.slice(range.start, range.end)}
      </strong>,
    );
    end = range.end;
  }
  return (
    <>
      {parts}
      {text.slice(end)}
    </>
  );
}

/** Stash gives an entity without an image of its own a placeholder, marked `default=true` */
const hasOwnImage = (imagePath: string | null | undefined): imagePath is string =>
  !!imagePath && !imagePath.includes("default=true");

function count(number: number, noun: string) {
  return `${number.toLocaleString("en")} ${noun}${number === 1 ? "" : "s"}`;
}

/** A suggestion's label: its name, with a line of details under it */
function SuggestionLabel({ name, details }: { name: ReactNode; details?: ReactNode }) {
  return (
    <span className="search-suggestion">
      <span className="search-suggestion-name">{name}</span>
      {details && <span className="search-suggestion-details text-muted">{details}</span>}
    </span>
  );
}

/** A suggestion's details: what kind of thing it is first, as nothing else says so, then what's known of it */
function details(kind: string, ...more: ReactNode[]) {
  return [kind, ...more].filter(Boolean).map((detail, index) => (
    <React.Fragment key={index}>
      {index > 0 && " · "}
      {detail}
    </React.Fragment>
  ));
}

/** Something found, with what it's ranked by and how it's listed once it is */
type Suggestion = {
  fields: RankedFields;
  /** Its rows: a tag also has one for its markers, right under it */
  toItems: (match: { alias?: string; matchesName: boolean }) => CommandPaletteItem[];
};

/** How channels are labelled in the palette, as they're listed elsewhere */
function useChannelLabel() {
  const { availableSavedFilters, availableSavedFiltersLoading } = useMediaItemFilters();
  return (channel: ChannelConfig) => {
    const { prefix, name } = getChannelName(channel, availableSavedFilters, availableSavedFiltersLoading);
    return prefix + name;
  };
}

/**
 * Picking something: shows it in the feed (a saved channel, or anything else in a temporary one), remembers it as a
 * recent search, closes the palette and says what's shown
 */
function usePick(close: () => void) {
  const setFeedback = useFeedback((state) => state.setFeedback);
  const channelLabel = useChannelLabel();
  return (search: RecentSearch) => {
    if ("channelId" in search) setActiveChannel(search.channelId);
    const shown = findChannel("channelId" in search ? search.channelId : showTemporarySource(search.source));
    useTvConfig.getState().set("recentSearches", (searches) => addRecentSearch(searches, search));
    close();
    if (shown) setFeedback(channelLabel(shown), { displayDuration: 3000 });
  };
}

/** The last things picked, the latest first, bar channels and Stash filters that are gone */
function useRecentSearchItems(close: () => void): CommandPaletteItem[] {
  const recentSearches = useTvConfig((state) => state.recentSearches);
  const channels = useTvConfig((state) => state.channels);
  const { availableSavedFilters, availableSavedFiltersLoading } = useMediaItemFilters();
  const channelLabel = useChannelLabel();
  const pick = usePick(close);

  return recentSearches.flatMap((search) => {
    const channel =
      "channelId" in search ? channels.find(({ id }) => id === search.channelId) : channelForTarget(search.source);
    const source = channel?.sources[0];
    if (!source || getChannelSourceInfo(source, availableSavedFilters, availableSavedFiltersLoading).missing) return [];
    const { kind, icon } =
      "channelId" in search ? { kind: "Channel", icon: <TvChannelOutlineIcon /> } : describeSource(source);
    return [
      {
        id: `recent-${getRecentSearchKey(search)}`,
        icon: <SuggestionIcon>{icon}</SuggestionIcon>,
        label: <SuggestionLabel name={channelLabel(channel)} details={kind} />,
        onSelect: () => pick(search),
      },
    ];
  });
}

const entityKinds = {
  performer: { kind: "Performer", icon: <PersonFill /> },
  tag: { kind: "Tag", icon: <TagFill /> },
  studio: { kind: "Studio", icon: <Building /> },
};

/** What kind of thing a source not from a saved channel is, worded as the suggestions are */
function describeSource(source: ChannelSource): { kind: string; icon: ReactNode } {
  if (source.type === "stash-saved-filter") return { kind: "Saved filter", icon: <Funnel /> };
  if (source.type === "item-list") {
    return source.entityType === "scene" && source.ids.length === 1
      ? { kind: "Scene", icon: <Film /> }
      : { kind: "List", icon: <Film /> };
  }
  if (source.type === "temporary-filter") {
    const entityType = getFilterEntityType(source.filter);
    if (entityType) return entityKinds[entityType];
    if (source.filter.find_filter?.q && !Object.keys(source.filter.object_filter ?? {}).length) {
      return { kind: "Search", icon: <Search /> };
    }
  }
  return { kind: "Filter", icon: <Funnel /> };
}

/**
 * The palette's results for what's typed: searching for the text itself (`searches`), and what it matches, the best
 * matches first (`matches`)
 */
function useSearchItems(
  typed: string,
  {
    suggestionsFor,
    performers,
    tags,
    studios,
    scenes,
    sceneCount,
    markerCount,
    noScenes,
    noMarkers,
    loading,
  }: ReturnType<typeof useSearchResults>,
  close: () => void,
): { searches: CommandPaletteItem[]; matches: CommandPaletteItem[] } {
  const text = typed.trim();
  const isCurrent = suggestionsFor === text;
  // What the suggestions are matched to. As typed if it's for that, as a space after the last word affects the ranking
  const query = isCurrent ? typed : suggestionsFor;
  const channels = useTvConfig((state) => state.channels);
  const temporaryChannels = useGlobalState((state) => state.temporaryChannels);
  const { activeChannel, availableSavedFilters, availableSavedFiltersLoading } = useMediaItemFilters();
  const channelLabel = useChannelLabel();
  const pick = usePick(close);

  // Whether the last search to finish found nothing at all
  const foundNothing = useRef(false);

  if (!text) {
    foundNothing.current = false;
    return { searches: [], matches: [] };
  }

  const showSource = (source: ChannelSource) => pick({ source });
  const showFilter = (filter: TemporaryFilter) => showSource({ type: "temporary-filter", filter });

  // Every word typed, as Stash matches the rest
  const matchesText = (label: string) =>
    suggestionsFor
      .toLowerCase()
      .split(/\s+/)
      .every((word) => label.toLowerCase().includes(word));
  const alsoNamed = (alias: string | undefined) => alias && <>Also “{withMatch(alias, query)}”</>;

  // The saved channels, then the temporary ones, as the channel settings list them
  const channelSuggestions = [
    ...channels.map((channel) => ({ channel, temporary: false })),
    ...temporaryChannels.map((channel) => ({ channel, temporary: true })),
  ]
    .map(({ channel, temporary }) => ({ channel, temporary, label: channelLabel(channel) }))
    .filter(({ label }) => matchesText(label))
    .map(({ channel, temporary, label }): Suggestion => {
      const source = channel.sources[0];
      const sortedRandomly =
        !!source && getChannelSourceInfo(source, availableSavedFilters, availableSavedFiltersLoading).sortedRandomly;
      return {
        fields: {
          kind: "channel",
          name: getChannelName(channel, availableSavedFilters, availableSavedFiltersLoading).name,
        },
        toItems: () => [
          {
            id: `channel-${channel.id}`,
            icon: (
              <SuggestionIcon>
                <TvChannelOutlineIcon />
              </SuggestionIcon>
            ),
            // One not saved says so (as the channel settings' "Temporary Channels" do)
            label: (
              <SuggestionLabel
                name={withMatch(label, query)}
                details={details(temporary ? "Temporary channel" : "Channel", sortedRandomly && "Random order")}
              />
            ),
            description: channel.id === activeChannel?.id ? "Showing" : undefined,
            // A temporary channel won't be there next time, so it's remembered as what it shows
            onSelect: () => (temporary && source ? showSource(source) : pick({ channelId: channel.id })),
          },
        ],
      };
    });

  // What isn't a channel yet, bar what temporary channels are showing: those are suggested as the channels they are, as
  // the channel settings list them
  const temporaryTargetKeys = new Set(temporaryChannels.map((channel) => getSourceTargetKey(channel.sources[0])));
  const filterSuggestions = getFiltersNotChannels(channels, availableSavedFilters)
    .filter(({ target }) => !temporaryTargetKeys.has(getSourceTargetKey(target)))
    .map(({ target }) => ({ target, channel: channelForTarget(target) }))
    .map(({ target, channel }) => ({ target, channel, label: channelLabel(channel) }))
    .filter(({ label }) => matchesText(label))
    .map(
      ({ target, channel, label }): Suggestion => ({
        fields: {
          kind: "filter",
          name: getChannelName(channel, availableSavedFilters, availableSavedFiltersLoading).name,
        },
        toItems: () => [
          {
            id: `other-filter-${getSourceTargetKey(target)}`,
            icon: (
              <SuggestionIcon>
                <Funnel />
              </SuggestionIcon>
            ),
            label: (
              <SuggestionLabel
                name={withMatch(label, query)}
                details={details(target.type === "stash-saved-filter" ? "Saved filter" : "Filter")}
              />
            ),
            // In a temporary channel, as watching it for now from the "Add channel" dialog does
            onSelect: () => showSource(target),
          },
        ],
      }),
    );

  const performerSuggestions = performers.map(
    (performer): Suggestion => ({
      fields: {
        kind: "performer",
        name: performer.name,
        aliases: performer.alias_list,
        sceneCount: performer.scene_count,
        favorite: performer.favorite,
      },
      toItems: ({ alias }) => {
        const age = performer.birthdate
          ? TextUtils.age(performer.birthdate, performer.death_date ?? undefined)
          : undefined;
        return [
          {
            id: `performer-${performer.id}`,
            // Without an image of their own, Stash's placeholder (a silhouette), as Stash shows it
            icon: <Thumbnail kind="performer" imagePath={performer.image_path} keepPlaceholder />,
            label: (
              <SuggestionLabel
                name={
                  <>
                    {withMatch(performer.name, query)}
                    {performer.disambiguation && <span className="text-muted"> ({performer.disambiguation})</span>}
                    {performer.favorite && <HeartFill className="search-favorite" role="img" aria-label="Favourite" />}
                  </>
                }
                details={details(
                  "Performer",
                  ...(alias ? [alsoNamed(alias)] : [performer.country, age !== undefined && String(age)]),
                )}
              />
            ),
            description: count(performer.scene_count, "scene"),
            onSelect: () => showFilter(inRandomOrder(makeEntityFilter("performer", performer))),
          },
        ];
      },
    }),
  );

  const tagSuggestions = tags.map(
    (tag): Suggestion => ({
      fields: {
        kind: "tag",
        name: tag.name,
        aliases: tag.aliases,
        sceneCount: tag.scene_count,
        favorite: tag.favorite,
      },
      toItems: ({ alias }) => {
        const badge = <span className="tag-item badge badge-secondary">{withMatch(tag.name, query)}</span>;
        const showTag = (mode: GQL.FilterMode.Scenes | GQL.FilterMode.SceneMarkers) =>
          showFilter(inRandomOrder(makeEntityFilter("tag", tag, mode)));
        const items: CommandPaletteItem[] = [
          {
            id: `tag-${tag.id}`,
            icon: <Thumbnail kind="tag" imagePath={tag.image_path} fallback={<TagFill />} />,
            label: (
              <SuggestionLabel
                name={badge}
                details={details("Tag", alias ? alsoNamed(alias) : tag.parents[0] && `In ${tag.parents[0].name}`)}
              />
            ),
            description: count(tag.scene_count, "scene"),
            onSelect: () => showTag(GQL.FilterMode.Scenes),
          },
        ];
        if (tag.scene_marker_count > 0)
          items.push({
            id: `tag-markers-${tag.id}`,
            icon: (
              <span className="search-thumbnail icon markers" aria-hidden>
                <GeoAltFill />
              </span>
            ),
            label: <SuggestionLabel name={<>Markers tagged {badge}</>} />,
            description: count(tag.scene_marker_count, "marker"),
            onSelect: () => showTag(GQL.FilterMode.SceneMarkers),
          });
        return items;
      },
    }),
  );

  const studioSuggestions = studios.map(
    (studio): Suggestion => ({
      fields: {
        kind: "studio",
        name: studio.name,
        aliases: studio.aliases,
        sceneCount: studio.scene_count,
        favorite: studio.favorite,
      },
      toItems: ({ alias }) => [
        {
          id: `studio-${studio.id}`,
          icon: <Thumbnail kind="studio" imagePath={studio.image_path} fallback={<Building />} />,
          label: (
            <SuggestionLabel
              name={withMatch(studio.name, query)}
              details={details("Studio", alias ? alsoNamed(alias) : studio.parent_studio?.name)}
            />
          ),
          description: count(studio.scene_count, "scene"),
          onSelect: () => showFilter(inRandomOrder(makeEntityFilter("studio", studio))),
        },
      ],
    }),
  );

  const sceneSuggestions = scenes.map((scene): Suggestion => {
    const file = scene.files[0];
    const name = scene.title || file?.basename || `Scene ${scene.id}`;
    return {
      fields: { kind: "scene", name, isFileName: !scene.title },
      toItems: ({ matchesName }) => [
        {
          id: `scene-${scene.id}`,
          icon: <Thumbnail kind="scene" imagePath={scene.paths.screenshot} fallback={<Film />} />,
          label: (
            <SuggestionLabel
              name={withMatch(name, query)}
              details={details(
                "Scene",
                // Until every query's answered it could just be left from what was typed before
                !matchesName && !(isCurrent && loading) && "Matches its details",
                scene.studio?.name,
                scene.date,
              )}
            />
          ),
          description: file?.duration ? TextUtils.secondsToTimestamp(file.duration) : undefined,
          onSelect: () => showSource({ type: "item-list", entityType: "scene", name, ids: [scene.id] }),
        },
      ],
    };
  });

  const ranked = rankMatches(
    query,
    [
      ...channelSuggestions,
      ...filterSuggestions,
      ...performerSuggestions,
      ...tagSuggestions,
      ...studioSuggestions,
      ...sceneSuggestions,
    ],
    (suggestion) => suggestion.fields,
  );

  let scenesListed = 0;
  const matches = ranked
    .filter(({ item }) => item.fields.kind !== "scene" || ++scenesListed <= MAX_SCENES)
    .slice(0, MAX_RESULTS)
    .flatMap(({ item, alias, matchesName }) => item.toItems({ alias, matchesName }))
    // Again, as a tag can have two
    .slice(0, MAX_RESULTS);

  const nothingYet = noScenes && noMarkers && !matches.length;
  if (!loading) foundNothing.current = nothingYet;

  return {
    // With nothing to suggest either, the palette says that nothing matches in place of a row that can't be picked. It
    // stays away while more is typed until there's something, but one that was there doesn't go until it's known
    searches:
      foundNothing.current && nothingYet
        ? []
        : makeTextSearches(text, { sceneCount, markerCount, noScenes, noMarkers }, (mode) =>
            showFilter(makeSearchFilter(mode, text)),
          ),
    matches,
  };
}

/**
 * Searching for the text itself: for scenes, then for markers. Once it's known that none match, it says so instead, and
 * goes on doing so as more is typed until it's known that some do
 */
function makeTextSearches(
  text: string,
  {
    sceneCount,
    markerCount,
    noScenes,
    noMarkers,
  }: Pick<ReturnType<typeof useSearchResults>, "sceneCount" | "markerCount" | "noScenes" | "noMarkers">,
  search: (mode: GQL.FilterMode.Scenes | GQL.FilterMode.SceneMarkers) => void,
): CommandPaletteItem[] {
  const quotedText = (
    <>
      “<strong className="search-match">{text}</strong>”
    </>
  );
  const searchScenes: CommandPaletteItem = {
    id: "search-scenes",
    icon: (
      <SuggestionIcon>
        <Search />
      </SuggestionIcon>
    ),
    label: (
      <SuggestionLabel
        name={
          <>
            {noScenes ? "No scenes match" : "Scenes matching"} {quotedText}
          </>
        }
      />
    ),
    description: sceneCount ? count(sceneCount, "scene") : undefined,
    disabled: noScenes,
    onSelect: () => search(GQL.FilterMode.Scenes),
  };
  // One row for both, rather than two that can't be picked
  if (noScenes && noMarkers) {
    return [{ ...searchScenes, label: <SuggestionLabel name={<>No scenes or markers match {quotedText}</>} /> }];
  }
  return [
    searchScenes,
    {
      id: "search-markers",
      icon: (
        <SuggestionIcon>
          <GeoAltFill />
        </SuggestionIcon>
      ),
      label: (
        <SuggestionLabel
          name={
            <>
              {noMarkers ? "No markers match" : "Markers matching"} {quotedText}
            </>
          }
        />
      ),
      description: markerCount ? count(markerCount, "marker") : undefined,
      disabled: noMarkers,
      onSelect: () => search(GQL.FilterMode.SceneMarkers),
    },
  ];
}

/** A suggestion's icon, in a box the size of a thumbnail so suggestions' names line up */
function SuggestionIcon({ children }: { children: ReactNode }) {
  return (
    <span className="search-thumbnail icon" aria-hidden>
      {children}
    </span>
  );
}

/**
 * An entity's image, shaped for its kind (a performer's is portrait, a scene's landscape, a studio's a logo). Without one of its own, the
 * fallback (e.g. an icon), unless `keepPlaceholder`, which shows the placeholder Stash gives it
 */
function Thumbnail({
  kind,
  imagePath,
  fallback,
  keepPlaceholder = false,
}: {
  kind: "performer" | "tag" | "studio" | "scene";
  imagePath?: string | null;
  fallback?: ReactNode;
  keepPlaceholder?: boolean;
}) {
  const showImage = keepPlaceholder ? !!imagePath : hasOwnImage(imagePath);
  return (
    <span className={cx("search-thumbnail", kind, { icon: !showImage })} aria-hidden>
      {showImage && imagePath ? <img src={imagePath} alt="" loading="lazy" /> : fallback}
    </span>
  );
}
