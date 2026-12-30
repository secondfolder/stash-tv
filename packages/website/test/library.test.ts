import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { print } from "graphql";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { startBrowserMockStash } from "mock-stash/src/browser";
import { channelConfigSchema } from "tv-ui/src/components/channels/channel-config";
import { PLUGIN_NAMESPACE, TV_CONFIG_STORAGE_KEY } from "tv-ui/src/base/constants";
import { DEMO_SCENE_IDS, clipCredit, demoFixtures } from "../media-library/fixtures";
import { MEDIA_FACTS_FILE, MEDIA_PUBLIC_DIR } from "../media-library/paths";
import type { MediaFactsFile, Sources } from "../media-library/types";
import { creditsHtml } from "../vite-plugin-site";

/**
 * The demo library: its clips, the records made up for them, and the media built for them.
 *
 * @see docs/website.md § "The demo library"
 */

const sources = JSON.parse(
  readFileSync(path.resolve(import.meta.dirname, "../media-library/sources.json"), "utf-8"),
) as Sources;

/** Made-up facts, so the records can be checked without the media built */
const fakeFacts: MediaFactsFile = Object.fromEntries(
  DEMO_SCENE_IDS.map((id, i) => [
    id,
    {
      size: 1_000_000 + i,
      oshash: i.toString(16).padStart(16, "0"),
      duration: 60,
      width: 1280,
      height: 720,
      frameRate: 24,
      bitRate: 1_000_000,
      videoCodec: "h264",
      audioCodec: "aac",
    },
  ]),
);

describe("the demo library", () => {
  it("has a clip for every scene, and a scene for every clip", () => {
    expect(sources.clips.map((clip) => clip.id)).toEqual(DEMO_SCENE_IDS);
  });

  it("credits every film it uses, which are all checked and openly licensed", () => {
    for (const clip of sources.clips) {
      const source = sources.sources[clip.source];
      expect(source, clip.id).toBeDefined();
      expect(source.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(source.licence).toMatch(/^CC (BY|0)/);
      expect(creditsHtml(sources)).toContain(source.title);
    }
  });

  it("credits each clip's film in its scene's details, shown in the scene info panel", () => {
    const fixtures = demoFixtures(fakeFacts);
    for (const clip of sources.clips) {
      const scene = fixtures.scenes.find((candidate) => candidate.id === clip.id)!;
      const source = sources.sources[clip.source];
      expect(scene.details).toContain(clipCredit(source));
      expect(clipCredit(source)).toContain(source.author);
      expect(scene.urls).toEqual([source.page, source.licenceUrl]);
    }
    const saved = JSON.parse(fixtures.pluginConfig[PLUGIN_NAMESPACE][TV_CONFIG_STORAGE_KEY] as string);
    expect(saved.state.sceneInfoLayout.flat()).toContain("urls");
  });

  it("has every marker within its clip", () => {
    const fixtures = demoFixtures(fakeFacts);
    for (const marker of fixtures.markers) {
      const clip = sources.clips.find((candidate) => candidate.id === marker.scene_id)!;
      expect(marker.seconds, marker.title).toBeLessThan(clip.duration);
    }
  });

  it("refers only to tags, performers, studios and filters it has", () => {
    const fixtures = demoFixtures(fakeFacts);
    const tags = new Set(fixtures.tags.map((tag) => tag.id));
    const performers = new Set(fixtures.performers.map((performer) => performer.id));
    const studios = new Set(fixtures.studios.map((studio) => studio.id));
    for (const scene of fixtures.scenes) {
      for (const tag of scene.tag_ids) expect(tags, `${scene.id}: ${tag}`).toContain(tag);
      for (const performer of scene.performer_ids) expect(performers, `${scene.id}: ${performer}`).toContain(performer);
      expect(studios).toContain(scene.studio_id);
    }
    for (const marker of fixtures.markers) {
      for (const tag of [marker.primary_tag_id, ...marker.tag_ids]) expect(tags, `${marker.id}: ${tag}`).toContain(tag);
    }
    for (const studio of fixtures.studios)
      if (studio.parent_studio_id) expect(studios).toContain(studio.parent_studio_id);
  });

  it("starts visitors with channels the app reads, from filters it has", async () => {
    const fixtures = demoFixtures(fakeFacts);
    const saved = JSON.parse(fixtures.pluginConfig[PLUGIN_NAMESPACE][TV_CONFIG_STORAGE_KEY] as string);
    const filterIds = new Set(fixtures.savedFilters.map((filter) => filter.id));
    for (const channel of saved.state.channels) {
      await expect(channelConfigSchema.validate(channel)).resolves.toBeDefined();
      for (const source of channel.sources) {
        if (source.type === "stash-saved-filter") expect(filterIds).toContain(source.savedFilterId);
        if (source.type === "item-list") for (const id of source.ids) expect(DEMO_SCENE_IDS).toContain(id);
      }
    }
  });

  it("runs in the in-page mock", async () => {
    const mock = startBrowserMockStash({ fixtures: demoFixtures(fakeFacts), baseUrl: "https://site.example" });
    const response = await mock.fetch(
      new Request("https://site.example/graphql", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          query: print(GQL.FindFullScenesForTvDocument),
          variables: { filter: { per_page: -1 } },
        }),
      }),
    );
    const body = (await response.json()) as { data: { findScenes: { count: number } }; errors?: unknown };
    expect(body.errors).toBeUndefined();
    expect(body.data.findScenes.count).toBe(DEMO_SCENE_IDS.length);
  });

  describe.skipIf(!existsSync(MEDIA_FACTS_FILE))("once its media's built (`yarn website:media`)", () => {
    const facts = () => JSON.parse(readFileSync(MEDIA_FACTS_FILE, "utf-8")) as MediaFactsFile;

    it("has every clip's media", () => {
      for (const id of DEMO_SCENE_IDS) {
        const fact = facts()[id];
        expect(fact, id).toBeDefined();
        for (const file of ["stream.mp4", "preview.mp4", "screenshot.jpg"]) {
          expect(existsSync(path.join(MEDIA_PUBLIC_DIR, "media", "scenes", id, file)), `${id}/${file}`).toBe(true);
        }
        for (const file of [`${fact.oshash}_sprite.jpg`, `${fact.oshash}_thumbs.vtt`]) {
          expect(existsSync(path.join(MEDIA_PUBLIC_DIR, "media", "sprites", file)), `${id}: ${file}`).toBe(true);
        }
      }
    });

    it("builds the demo's fixtures from it", () => {
      expect(demoFixtures().scenes).toHaveLength(DEMO_SCENE_IDS.length);
    });
  });
});
