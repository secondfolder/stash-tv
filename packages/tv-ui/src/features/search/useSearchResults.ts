import { useEffect, useRef, useState } from "react";
import { useQuery } from "@apollo/client";
import {
  markerCountVariables,
  sceneSearchVariables,
  searchVariables,
  SearchMarkerCountForTvDocument,
  SearchPerformersForTvDocument,
  SearchScenesForTvDocument,
  SearchStudiosForTvDocument,
  SearchTagsForTvDocument,
} from "./search-queries";

/** How long typing has to pause before the text is searched for, so each key typed doesn't send its own queries */
export const SEARCH_DEBOUNCE_MS = 250;

/** The last value there was, kept while there's none, until told to forget it */
function useLatest<Value>(value: Value | undefined, forget: boolean): Value | undefined {
  const latest = useRef<Value>();
  if (forget) latest.current = undefined;
  else if (value !== undefined) latest.current = value;
  return latest.current;
}

/**
 * The performers, tags, studios and scenes matching the text, and how many scenes and markers do, searched for once
 * typing pauses. Each arrives as soon as its query answers, the results for what was typed before staying until then,
 * so the list doesn't empty and refill as the user types. Clearing the text forgets them. In no useful order: see
 * `rankMatches()`.
 *
 * @see docs/search.md § "Suggestions"
 */
export function useSearchResults(query: string) {
  const text = query.trim();
  const [searched, setSearched] = useState(text);
  useEffect(() => {
    if (!text) {
      setSearched("");
      return;
    }
    const timeout = setTimeout(() => setSearched(text), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [text]);

  const skip = !searched;
  const performers = useQuery(SearchPerformersForTvDocument, { variables: searchVariables(searched), skip });
  const tags = useQuery(SearchTagsForTvDocument, { variables: searchVariables(searched), skip });
  const studios = useQuery(SearchStudiosForTvDocument, { variables: searchVariables(searched), skip });
  // Not cached, as it would replace the paths of any of these scenes in the feed with only what's asked for here
  const scenes = useQuery(SearchScenesForTvDocument, {
    variables: sceneSearchVariables(searched),
    skip,
    fetchPolicy: "no-cache",
  });
  const markerCount = useQuery(SearchMarkerCountForTvDocument, { variables: markerCountVariables(searched), skip });

  const suggesting = [performers, tags, studios, scenes];
  // How many match what was typed before says nothing of how many match this
  const isCurrent = searched === text;

  const latestPerformers = useLatest(performers.data, !text);
  const latestTags = useLatest(tags.data, !text);
  const latestStudios = useLatest(studios.data, !text);
  const latestScenes = useLatest(scenes.data, !text);
  // Not kept if counting fails, as it then never would be known for this text
  const latestSceneCount = useLatest(scenes.data?.findScenes.count, !text || !!scenes.error);
  const latestMarkerCount = useLatest(markerCount.data?.findSceneMarkers.count, !text || !!markerCount.error);
  const answered = suggesting.some((result) => !result.loading);
  const lastAnswered = useLatest(answered ? searched : undefined, !text);

  return {
    /**
     * Whether suggestions for what's typed are still to come, or with no scenes matching, whether any markers do: with
     * none either, one row says so for both, which moves the suggestions up
     */
    loading:
      !!text &&
      (!isCurrent ||
        suggesting.some((result) => result.loading) ||
        (scenes.data?.findScenes.count === 0 && markerCount.loading)),
    /**
     * The text the suggestions are for: what's typed once any query for it has answered, and until then what was typed
     * before, so the list stays as it was rather than being put in a new order with nothing new in it
     */
    suggestionsFor: lastAnswered || text,
    performers: latestPerformers?.findPerformers.performers ?? [],
    tags: latestTags?.findTags.tags ?? [],
    studios: latestStudios?.findStudios.studios ?? [],
    scenes: latestScenes?.findScenes.scenes ?? [],
    /** How many scenes match, once it's known */
    sceneCount: isCurrent ? scenes.data?.findScenes.count : undefined,
    /** How many markers match, once it's known */
    markerCount: isCurrent ? markerCount.data?.findSceneMarkers.count : undefined,
    /** Whether no scenes match, or until that's known, whether none matched what was typed before */
    noScenes: latestSceneCount === 0,
    /** Whether no markers match, or until that's known, whether none matched what was typed before */
    noMarkers: latestMarkerCount === 0,
    errors: [...suggesting, markerCount].map((result) => result.error).filter((error) => error !== undefined),
  };
}
