import { createEventEmitter, type EventEmitter } from "./events";
import type {
  Fixtures,
  JobRecord,
  MarkerRecord,
  PerformerRecord,
  SceneRecord,
  SavedFilterRecord,
  StudioRecord,
  TagRecord,
} from "./types";

export interface JobStatusUpdateEvent {
  type: "ADD" | "REMOVE" | "UPDATE";
  job: JobRecord;
}

export interface MockStore {
  readonly scenes: Map<string, SceneRecord>;
  readonly markers: Map<string, MarkerRecord>;
  readonly tags: Map<string, TagRecord>;
  readonly performers: Map<string, PerformerRecord>;
  readonly studios: Map<string, StudioRecord>;
  readonly savedFilters: Map<string, SavedFilterRecord>;
  /** plugin id -> config map (`configuration.plugins` / `configurePlugin`) */
  pluginConfig: Record<string, Record<string, unknown>>;
  /** `configuration.ui` / `configureUI` */
  uiConfig: Record<string, unknown>;
  /** The interface settings `configureInterface` has changed, over the configuration's defaults */
  interfaceConfig: Record<string, unknown>;
  readonly jobs: Map<string, JobRecord>;
  readonly scanComplete: EventEmitter<void>;
  readonly jobsUpdated: EventEmitter<JobStatusUpdateEvent>;
  now: () => string;
  /** The number each kind of id the store makes next will have (saved with the store, see `serializeStore()`) */
  readonly idCounters: Record<IdKind, number>;
  nextMarkerId(): string;
  nextTagId(): string;
  nextJobId(): string;
  nextFilterId(): string;
}

type IdKind = "marker" | "tag" | "job" | "filter";

export function createStore(fixtures: Fixtures): MockStore {
  const idCounters: Record<IdKind, number> = {
    marker: fixtures.markers.length + 1,
    tag: fixtures.tags.length + 1,
    job: 1,
    filter: fixtures.savedFilters.length + 1,
  };
  const nextId = (kind: IdKind) => () => `${kind}-${idCounters[kind]++}`;
  return {
    scenes: new Map(fixtures.scenes.map((s) => [s.id, s])),
    markers: new Map(fixtures.markers.map((m) => [m.id, m])),
    tags: new Map(fixtures.tags.map((t) => [t.id, t])),
    performers: new Map(fixtures.performers.map((p) => [p.id, p])),
    studios: new Map(fixtures.studios.map((s) => [s.id, s])),
    savedFilters: new Map(fixtures.savedFilters.map((f) => [f.id, f])),
    pluginConfig: structuredClone(fixtures.pluginConfig),
    uiConfig: structuredClone(fixtures.uiConfig),
    interfaceConfig: {},
    jobs: new Map(),
    scanComplete: createEventEmitter<void>(),
    jobsUpdated: createEventEmitter<JobStatusUpdateEvent>(),
    // To the second, as Stash keeps times
    now: () => new Date().toISOString().replace(/\.\d+Z$/, "Z"),
    idCounters,
    nextMarkerId: nextId("marker"),
    nextTagId: nextId("tag"),
    nextJobId: nextId("job"),
    nextFilterId: nextId("filter"),
  };
}

/** Everything a store holds, as plain JSON (see `serializeStore()`) */
export interface SerializedStore extends Fixtures {
  interfaceConfig: Record<string, unknown>;
  jobs: JobRecord[];
  idCounters: Record<IdKind, number>;
}

/**
 * A store's data as plain JSON, to save it (the website's demo keeps each visitor's store in `localStorage`) and
 * restore it with `restoreStore()`. Its collections, configs and id counters, but not its event subscribers.
 */
export function serializeStore(store: MockStore): SerializedStore {
  return structuredClone({
    scenes: [...store.scenes.values()],
    markers: [...store.markers.values()],
    tags: [...store.tags.values()],
    performers: [...store.performers.values()],
    studios: [...store.studios.values()],
    savedFilters: [...store.savedFilters.values()],
    pluginConfig: store.pluginConfig,
    uiConfig: store.uiConfig,
    interfaceConfig: store.interfaceConfig,
    jobs: [...store.jobs.values()],
    idCounters: store.idCounters,
  });
}

/** A store from what `serializeStore()` gave */
export function restoreStore(serialized: SerializedStore): MockStore {
  const { interfaceConfig, jobs, idCounters, ...fixtures } = structuredClone(serialized);
  const store = createStore(fixtures);
  store.interfaceConfig = interfaceConfig;
  for (const job of jobs) store.jobs.set(job.id, job);
  Object.assign(store.idCounters, idCounters);
  return store;
}

/** Expand a tag id set to include descendants (hierarchical tag criteria include children). */
export function expandTagIds(store: MockStore, tagIds: string[]): Set<string> {
  const result = new Set<string>();
  const queue = [...tagIds];
  while (queue.length) {
    const id = queue.shift()!;
    if (result.has(id)) continue;
    const tag = store.tags.get(id);
    if (!tag) continue;
    result.add(id);
    queue.push(...tag.child_ids);
  }
  return result;
}

/** The studios and their sub-studios (any depth, as with `expandTagIds`) */
export function expandStudioIds(store: MockStore, studioIds: string[]): Set<string> {
  const result = new Set<string>();
  const queue = [...studioIds];
  while (queue.length) {
    const id = queue.shift()!;
    if (result.has(id) || !store.studios.has(id)) continue;
    result.add(id);
    for (const studio of store.studios.values()) {
      if (studio.parent_studio_id === id) queue.push(studio.id);
    }
  }
  return result;
}

export function markerTagIds(marker: MarkerRecord): string[] {
  return [marker.primary_tag_id, ...marker.tag_ids];
}

export function addJob(store: MockStore, description: string): JobRecord {
  const job: JobRecord = {
    id: store.nextJobId(),
    status: "FINISHED",
    subTasks: null,
    description,
    progress: 1,
    startTime: store.now(),
    endTime: store.now(),
    addTime: store.now(),
    error: null,
  };
  store.jobs.set(job.id, job);
  store.jobsUpdated.emit({ type: "ADD", job });
  return job;
}
