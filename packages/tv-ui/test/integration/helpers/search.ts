import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect } from "vitest";
import type { BootedApp } from "./harness";
import { actionButton, click } from "./feed";

/** Helpers for tests of the search palette (see docs/search.md) */

/** The search palette's text field, once it's open */
export function searchField() {
  return screen.getByRole("combobox", { name: "Search" });
}

/** Open the search palette with the current slide's search button */
export async function openSearch(app: BootedApp) {
  click(await actionButton(app, "Search"));
  return await waitFor(searchField);
}

/** Type into the search palette, returning its list of suggestions once what was typed has been searched for */
export async function typeSearch(text: string) {
  const field = searchField();
  act(() => field.focus());
  await userEvent.keyboard(text);
  await waitFor(() => expect(screen.queryByText("Searching…")).not.toBeInTheDocument());
  return screen.getByRole("listbox", { name: "Search" });
}

/** What each kind of suggestion says it is, on the line under its name */
export type SuggestionKind =
  "Channel" | "Temporary channel" | "Saved filter" | "Performer" | "Tag" | "Studio" | "Scene";

/** Every row's text, in order: the two searches for the text itself, then the suggestions */
export function rows(listbox: HTMLElement) {
  return within(listbox)
    .getAllByRole("option")
    .map((option) => option.textContent ?? "");
}

/** The suggestions of a kind, by their text */
export function suggestionsOf(listbox: HTMLElement, kind: SuggestionKind) {
  return findSuggestions(listbox, kind).map((option) => option.textContent ?? "");
}

function findSuggestions(listbox: HTMLElement, kind: SuggestionKind) {
  return within(listbox)
    .queryAllByRole("option")
    .filter((option) => {
      const details = option.querySelector(".search-suggestion-details")?.textContent;
      return details === kind || details?.startsWith(`${kind} · `);
    });
}

/** The suggestion of a kind whose text includes the given text */
export function suggestion(listbox: HTMLElement, kind: SuggestionKind, text: string) {
  const option = findSuggestions(listbox, kind).find((option) => option.textContent?.includes(text));
  if (!option) throw new Error(`No "${kind}" suggestion with "${text}"`);
  return option;
}

/** The row for a tag's markers */
export function tagMarkersSuggestion(listbox: HTMLElement, tagName: string) {
  return within(listbox).getByRole("option", { name: new RegExp(`^Markers tagged ${tagName}`) });
}
