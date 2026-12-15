import React, { ReactNode, useEffect, useState } from "react";
import { Spinner } from "react-bootstrap";
import cx from "classnames";
import { Building, Funnel, GeoAltFill, HeartFill, Search, TagFill, XLg } from "react-bootstrap-icons";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import TextUtils from "stash-ui/dist/src/utils/text";
import TvChannelOutlineIcon from "../../assets/tv-channel-outline.svg?react";
import { CommandPalette, type CommandPaletteItem } from "../CommandPalette";
import { useGlobalState } from "../../store/globalState";
import { useTvConfig } from "../../store/tvConfig";
import {
  setActiveChannel,
  showTemporaryFilter,
  showTemporarySource,
  useMediaItemFilters,
} from "../../hooks/useMediaItemFilters";
import { onShortcut } from "../../helpers/shortcut-actions/input";
import { useFeedback } from "../FeedbackOverlay";
import {
  channelForTarget,
  getChannelName,
  getChannelSourceInfo,
  getFiltersNotChannels,
  getSourceTargetKey,
  type ChannelConfig,
  type TemporaryFilter,
} from "../channels/channel-config";
import { findChannel } from "../channels/channel-lists";
import { inRandomOrder, makeEntityFilter, makeSearchFilter } from "../channels/temporary-filter";
import { useSearchResults } from "./useSearchResults";
import type { SearchPerformer, SearchStudio, SearchTag } from "./search-queries";
import { useShallow } from "zustand/react/shallow";
import "./SearchPalette.scss";

/**
 * The search palette: typing into it suggests a search for the text itself (for scenes or markers), and the channels,
 * filters that aren't channels yet, performers, tags and studios it matches. Picking one shows it in the feed, in a
 * temporary channel (the one already showing it, or a new one, in random order for a performer, tag or studio), except
 * a channel, which the feed switches to. Enter picks the first, searching scenes for the text. Opened by the search action button, or the `search` shortcut (`/`).
 *
 * @see docs/search.md
 */
export function SearchPalette() {
  const { searchOpen, set: setGlobalState } = useGlobalState(useShallow(state => ({
    searchOpen: state.searchOpen,
    set: state.set,
  })));
  const [query, setQuery] = useState("");

  useEffect(() => onShortcut("press", (trigger) => {
    if (!trigger.match(["search"])) return;
    // So the key isn't typed into the palette's field once it has focus (and Firefox's quick find doesn't open on `/`)
    trigger.preventDefault();
    setGlobalState("searchOpen", true);
  }), [setGlobalState]);

  const close = () => {
    setGlobalState("searchOpen", false);
    // It's empty the next time it's opened
    setQuery("");
  };

  const results = useSearchResults(query);
  const items = useSearchItems(query, results, close);
  const nothingFound = !results.loading && !!query.trim() && items.every((item) => item.group === undefined);

  return <CommandPalette
    show={searchOpen}
    onClose={close}
    label="Search"
    placeholder="Search scenes, markers, performers, tags…"
    className="SearchPalette"
    query={query}
    onQueryChange={setQuery}
    inputPrefix={<Search aria-hidden />}
    actions={query ? [{ label: "Clear", icon: <XLg aria-hidden />, onClick: () => setQuery(""), focusInput: true }] : []}
    items={items}
    status={
      results.errors.length ? <span className="text-danger">Couldn't search: {results.errors[0].message}</span>
      : results.loading ? <span className="search-palette-loading text-muted"><Spinner animation="border" size="sm" /> Searching…</span>
      : nothingFound ? <span className="text-muted">No channels, filters, performers, tags or studios match.</span>
      : null
    }
  />;
}

/** What's typed, in bold where it is in the text (the first time, ignoring case) */
function withMatch(text: string, query: string): ReactNode {
  const index = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (index === -1) return text;
  return <>
    {text.slice(0, index)}
    <strong className="search-match">{text.slice(index, index + query.length)}</strong>
    {text.slice(index + query.length)}
  </>;
}

/** An alias matching what's typed, to show why an entity whose name doesn't is suggested */
function matchingAlias(name: string, aliases: string[], query: string) {
  const lowerQuery = query.toLowerCase();
  if (name.toLowerCase().includes(lowerQuery)) return undefined;
  return aliases.find((alias) => alias.toLowerCase().includes(lowerQuery));
}

/** Stash gives an entity without an image of its own a placeholder, marked `default=true` */
const hasOwnImage = (imagePath: string | null | undefined): imagePath is string =>
  !!imagePath && !imagePath.includes("default=true");

function count(number: number, noun: string) {
  return `${number} ${noun}${number === 1 ? "" : "s"}`;
}

/** A suggestion's label: its name, with a line of details under it */
function SuggestionLabel({ name, details }: { name: ReactNode; details?: ReactNode }) {
  return <span className="search-suggestion">
    <span className="search-suggestion-name">{name}</span>
    {details && <span className="search-suggestion-details text-muted">{details}</span>}
  </span>;
}

const joinDetails = (...details: (string | null | undefined | false)[]) => details.filter(Boolean).join(" · ");

/**
 * The palette's results for what's typed: searching for the text itself first, then what it matches, grouped by kind
 */
function useSearchItems(
  query: string,
  { performers, tags, studios, searched }: ReturnType<typeof useSearchResults>,
  close: () => void,
): CommandPaletteItem[] {
  const text = query.trim();
  const channels = useTvConfig((state) => state.channels);
  const temporaryChannels = useGlobalState((state) => state.temporaryChannels);
  const { activeChannel, availableSavedFilters, availableSavedFiltersLoading } = useMediaItemFilters();
  const setFeedback = useFeedback(state => state.setFeedback);

  if (!text) return [];

  const channelLabel = (channel: ChannelConfig) => {
    const { prefix, name } = getChannelName(channel, availableSavedFilters, availableSavedFiltersLoading);
    return prefix + name;
  };

  const showFilter = (filter: TemporaryFilter) => {
    const shown = findChannel(showTemporaryFilter(filter));
    close();
    if (shown) setFeedback(channelLabel(shown), { displayDuration: 3000 });
  };

  const searchItems: CommandPaletteItem[] = [
    {
      id: "search-scenes",
      icon: <SuggestionIcon><Search /></SuggestionIcon>,
      label: <SuggestionLabel name={<>Scenes matching “<strong className="search-match">{text}</strong>”</>} />,
      onSelect: () => showFilter(makeSearchFilter(GQL.FilterMode.Scenes, text)),
    },
    {
      id: "search-markers",
      icon: <SuggestionIcon><GeoAltFill /></SuggestionIcon>,
      label: <SuggestionLabel name={<>Markers matching “<strong className="search-match">{text}</strong>”</>} />,
      onSelect: () => showFilter(makeSearchFilter(GQL.FilterMode.SceneMarkers, text)),
    },
  ];

  // What isn't a channel yet, bar what temporary channels are showing: those are suggested as the channels they are, as
  // the channel settings list them
  const temporaryTargetKeys = new Set(temporaryChannels.map((channel) => getSourceTargetKey(channel.sources[0])));
  const filtersNotChannels = getFiltersNotChannels(channels, availableSavedFilters)
    .filter(({ target }) => !temporaryTargetKeys.has(getSourceTargetKey(target)));

  // The saved channels, then the temporary ones, as the channel settings list them
  const channelItems = [
    ...channels.map((channel) => ({ channel, temporary: false })),
    ...temporaryChannels.map((channel) => ({ channel, temporary: true })),
  ]
    .map(({ channel, temporary }) => ({ channel, temporary, label: channelLabel(channel) }))
    .filter(({ label }) => label.toLowerCase().includes(text.toLowerCase()))
    .map(({ channel, temporary, label }): CommandPaletteItem => {
      const source = channel.sources[0];
      // Not saved (as the channel settings' "Temporary Channels" say), whatever it shows
      const kind = temporary ? "Temporary" : source?.type === "stash-saved-filter" ? "Saved filter" : undefined;
      const sortedRandomly = !!source && getChannelSourceInfo(source, availableSavedFilters, availableSavedFiltersLoading).sortedRandomly;
      return {
        id: `channel-${channel.id}`,
        group: "Channels",
        icon: <SuggestionIcon><TvChannelOutlineIcon /></SuggestionIcon>,
        label: <SuggestionLabel name={withMatch(label, text)} details={joinDetails(kind, sortedRandomly && "Random order")} />,
        description: channel.id === activeChannel?.id ? "Showing" : undefined,
        onSelect: () => {
          setActiveChannel(channel.id);
          close();
          setFeedback(label, { displayDuration: 3000 });
        },
      };
    });

  // Below the channels, as they're what the user chose to keep
  const otherFilterItems = filtersNotChannels
    .map(({ target }) => ({ target, label: channelLabel(channelForTarget(target)) }))
    .filter(({ label }) => label.toLowerCase().includes(text.toLowerCase()))
    .map(({ target, label }): CommandPaletteItem => {
      return {
        id: `other-filter-${getSourceTargetKey(target)}`,
        group: "Other filters",
        icon: <SuggestionIcon><Funnel /></SuggestionIcon>,
        label: <SuggestionLabel
          name={withMatch(label, text)}
          details={target.type === "stash-saved-filter" ? "Saved filter" : undefined}
        />,
        // In a temporary channel, as watching it for now from the "Add channel" dialog does
        onSelect: () => {
          showTemporarySource(target);
          close();
          setFeedback(label, { displayDuration: 3000 });
        },
      };
    });

  const performerItems = performers.map((performer): CommandPaletteItem => ({
    id: `performer-${performer.id}`,
    group: "Performers",
    // Without an image of their own, Stash's placeholder (a silhouette), as Stash shows it
    icon: <Thumbnail kind="performer" imagePath={performer.image_path} keepPlaceholder />,
    label: <SuggestionLabel
      name={<>
        {withMatch(performer.name, searched)}
        {performer.disambiguation && <span className="text-muted"> ({performer.disambiguation})</span>}
        {performer.favorite && <HeartFill className="search-favorite" role="img" aria-label="Favourite" />}
      </>}
      details={performerDetails(performer, searched)}
    />,
    description: count(performer.scene_count, "scene"),
    onSelect: () => showFilter(inRandomOrder(makeEntityFilter("performer", performer))),
  }));

  const tagItem = (tag: SearchTag, markers: boolean): CommandPaletteItem => ({
    id: `${markers ? "tag-markers" : "tag"}-${tag.id}`,
    group: markers ? "Markers by tag" : "Tags",
    icon: <Thumbnail kind="tag" imagePath={tag.image_path} fallback={<TagFill />} />,
    label: <SuggestionLabel
      name={<span className="tag-item badge badge-secondary">{withMatch(tag.name, searched)}</span>}
      details={tagDetails(tag, searched)}
    />,
    description: markers ? count(tag.scene_marker_count, "marker") : count(tag.scene_count, "scene"),
    onSelect: () => showFilter(inRandomOrder(
      makeEntityFilter("tag", tag, markers ? GQL.FilterMode.SceneMarkers : GQL.FilterMode.Scenes),
    )),
  });

  const studioItems = studios.map((studio): CommandPaletteItem => ({
    id: `studio-${studio.id}`,
    group: "Studios",
    icon: <Thumbnail kind="studio" imagePath={studio.image_path} fallback={<Building />} />,
    label: <SuggestionLabel name={withMatch(studio.name, searched)} details={studioDetails(studio, searched)} />,
    description: count(studio.scene_count, "scene"),
    onSelect: () => showFilter(inRandomOrder(makeEntityFilter("studio", studio))),
  }));

  return [
    ...searchItems,
    ...channelItems,
    ...otherFilterItems,
    ...performerItems,
    ...tags.map((tag) => tagItem(tag, false)),
    ...tags.filter((tag) => tag.scene_marker_count > 0).map((tag) => tagItem(tag, true)),
    ...studioItems,
  ];
}

function performerDetails(performer: SearchPerformer, query: string) {
  const alias = matchingAlias(performer.name, performer.alias_list, query);
  if (alias) return <>Also “{withMatch(alias, query)}”</>;
  const age = performer.birthdate ? TextUtils.age(performer.birthdate, performer.death_date ?? undefined) : undefined;
  return joinDetails(performer.country, age !== undefined && String(age));
}

function tagDetails(tag: SearchTag, query: string) {
  const alias = matchingAlias(tag.name, tag.aliases, query);
  if (alias) return <>Also “{withMatch(alias, query)}”</>;
  return tag.parents[0] ? `In ${tag.parents[0].name}` : undefined;
}

function studioDetails(studio: SearchStudio, query: string) {
  const alias = matchingAlias(studio.name, studio.aliases, query);
  if (alias) return <>Also “{withMatch(alias, query)}”</>;
  return studio.parent_studio?.name;
}

/** A suggestion's icon, in a box the size of a thumbnail so suggestions' names line up */
function SuggestionIcon({ children }: { children: ReactNode }) {
  return <span className="search-thumbnail icon" aria-hidden>{children}</span>;
}

/**
 * An entity's image, shaped for its kind (a performer's is portrait, a studio's a logo). Without one of its own, the
 * fallback (e.g. an icon), unless `keepPlaceholder`, which shows the placeholder Stash gives it
 */
function Thumbnail({ kind, imagePath, fallback, keepPlaceholder = false }: {
  kind: "performer" | "tag" | "studio";
  imagePath?: string | null;
  fallback?: ReactNode;
  keepPlaceholder?: boolean;
}) {
  const showImage = keepPlaceholder ? !!imagePath : hasOwnImage(imagePath);
  return <span className={cx("search-thumbnail", kind, { icon: !showImage })} aria-hidden>
    {showImage && imagePath ? <img src={imagePath} alt="" loading="lazy" /> : fallback}
  </span>;
}
