import React, { useEffect, useMemo, useState } from "react";
import { Button } from "react-bootstrap";
import objectHash from "object-hash";
import { queryFindTagsByIDForSelect } from "stash-ui/dist/src/core/StashService";
import type { Tag } from "stash-ui/dist/src/components/Tags/TagSelect";
import { getLogger } from "@logtape/logtape";
import "./EditTagSelectionForm.css";
import { TagSelect } from "stash-ui/wrappers/components/TagSelect";
import { Tag as TagBadge } from "../tags/tag";

const logger = getLogger(["stash-tv", "EditTagSelectionForm"]);

export type SlimTag = Omit<Tag, "aliases" | "stash_ids"> & Partial<Pick<Tag, "aliases" | "stash_ids">>;

export function EditTagSelectionForm({
  initialTags,
  pinnedTagIds,
  save,
  cancel,
}: {
  initialTags: SlimTag[];
  pinnedTagIds?: string[];
  save: (tags: SlimTag[]) => void;
  cancel: () => void;
}) {
  const [selectedTags, setSelectedTags] = useState<SlimTag[]>(initialTags);
  const [pinnedTags, setPinnedTags] = useState<Tag[]>([]);
  const nonSelectedPinnedTags = useMemo(
    () => pinnedTags.filter((tag) => !selectedTags.some((t) => t.id === tag.id)),
    [pinnedTags, selectedTags],
  );

  const pinnedTagsKey = objectHash(pinnedTagIds?.toSorted() || []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: fetched again only as which tags are pinned changes, not with each new array of them
  useEffect(() => {
    if (!pinnedTagIds || !pinnedTagIds.length) return;
    queryFindTagsByIDForSelect(pinnedTagIds)
      .then((result) => setPinnedTags(result.data.findTags.tags))
      .catch((error) => {
        logger.error(`Error when fetching tags ${pinnedTagIds.join(", ")} for edit tags form: {error}`, { error });
      });
  }, [pinnedTagsKey]);

  const tagsChanged = useMemo(
    () =>
      initialTags.length !== selectedTags.length ||
      initialTags.some((savedTag) => !selectedTags.some((draftTag) => draftTag.id === savedTag.id)),
    [initialTags, selectedTags],
  );
  return (
    <div className="EditTagSelectionForm">
      <div className="main">
        <TagSelect
          isMulti
          // TagSelect reads its values' aliases only if they're there, and never their stash_ids
          values={selectedTags as Tag[]}
          onSelect={(tags: Tag[]) => setSelectedTags(tags)}
          hoverPlacement="top"
        />
        <div className="actions">
          <Button
            variant="primary"
            onClick={() => {
              save(selectedTags);
              cancel();
            }}
            data-testid="MediaSlide--editTagsSaveButton"
            disabled={!tagsChanged}
          >
            Save
          </Button>
          <Button variant="secondary" onClick={cancel}>
            Cancel
          </Button>
        </div>
      </div>
      {Boolean(nonSelectedPinnedTags.length) && (
        <div className="pinned">
          {nonSelectedPinnedTags.map((tag) => (
            <TagBadge
              tag={tag}
              key={tag.id}
              onClick={() => {
                setSelectedTags((selectedTags) => [...selectedTags, tag]);
              }}
              icon="add"
            />
          ))}
        </div>
      )}
    </div>
  );
}
