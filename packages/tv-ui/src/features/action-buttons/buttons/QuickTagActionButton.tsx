import React, { useEffect, useState } from "react";
import * as yup from "yup";
import ActionButtonBase, { ActionButtonIcon } from "../ActionButtonBase";
import { sharedActionButtonSchema } from "../action-button-config";
import { type ActionButtonIconName, actionButtonIcons } from "../icons";
import type { ActionButtonDefinitionInput } from "./";
import cx from "classnames";
import { queryFindTagsByIDForSelect } from "stash-ui/dist/src/core/StashService";
import { useMediaItemTags } from "../../../shared/hooks/useMediaItemTags";
import type { MediaItem } from "../../../shared/helpers/mediaItem";
import { getLogger } from "@logtape/logtape";
import type { Tag } from "stash-ui/wrappers/components/TagSelect";
import type { useFormik } from "formik";
import { Form } from "react-bootstrap";
import { TagIdSelect } from "stash-ui/wrappers/components/TagIdSelect";
import { IconSelect } from "../IconSelect";

const logger = getLogger(["stash-tv", "QuickTagActionButton"]);

const id = "quick-tag";

const configSchema = sharedActionButtonSchema.shape({
  buttonType: yup.string().oneOf([id]).required(),
  iconId: yup.string().required(),
  tagId: yup.string().required(),
});

export const buttonDefinition = {
  id,
  title: QuickTagTitle,
  icon: actionButtonIcons["add-tag"].states,
  info: "Adds its tag to the scene or marker, or removes it if it's already there.",
  components: {
    button: QuickTagActionButton,
    settings: SettingsForm,
  },
  newButtonOptions: () => ({ iconId: "add-tag", tagId: "" }),
  isRepeatable: true,
  configSchema,
} as const satisfies ActionButtonDefinitionInput<yup.InferType<typeof configSchema>>;

function QuickTagTitle({ state, config }: { state: string; config?: Record<string, unknown> }) {
  const [tag, setTag] = useState<Tag>();
  const isConfigValid = !config || config.buttonType === id;
  const tagId = isConfigValid && typeof config?.tagId === "string" ? config.tagId : null;
  useEffect(() => {
    if (!tagId) return;
    queryFindTagsByIDForSelect([tagId]).then(
      (result) => result.data.findTags.tags[0] && setTag(result.data.findTags.tags[0]),
    );
  }, [tagId]);

  if (!isConfigValid) {
    logger.error("Invalid config for quick tag action button title {*}", { config });
    return <strong>?</strong>;
  }
  if (state === "active") {
    return <>{tag ? `Remove "${tag.name}" from scene/marker` : "Remove tag from scene/marker"}</>;
  } else if (state === "inactive") {
    return <>{tag ? `Add "${tag.name}" to scene/marker` : "Add tag to scene/marker"}</>;
  } else {
    logger.error("Unexpected state in QuickTagActionButton title function", { state });
    return <strong>?</strong>;
  }
}

export function QuickTagActionButton({ config, mediaItem }: { config: Record<string, unknown>; mediaItem: MediaItem }) {
  try {
    const { tagId } = buttonDefinition.configSchema.validateSync(config);
    return <QuickTagButton config={config} tagId={tagId} mediaItem={mediaItem} />;
  } catch (error) {
    logger.error("Invalid config for quick tag action button", { error, config });
    return <strong>?</strong>;
  }
}

function QuickTagButton({
  config,
  tagId,
  mediaItem,
}: {
  config: Record<string, unknown>;
  tagId: string;
  mediaItem: MediaItem;
}) {
  const [tagName, setTagName] = useState<string>(`Tag ID: ${tagId}`);
  const { tags, primaryTag, addTag, removeTag } = useMediaItemTags(mediaItem);

  useEffect(() => {
    queryFindTagsByIDForSelect([tagId]).then((result) =>
      setTagName((shown) => result.data.findTags.tags[0]?.name || shown),
    );
  }, [tagId]);

  const isPrimaryTag = primaryTag?.id === tagId;
  const mediaItemHasTag = isPrimaryTag || tags.some((tag) => tag.id === tagId);
  const sidePanel = isPrimaryTag ? (
    <>Marker's primary tag is "{tagName}" and a markers's primary tag cannot be removed.</>
  ) : null;

  return (
    <ActionButtonBase
      state={mediaItemHasTag ? "active" : "inactive"}
      icon={buttonDefinition.icon}
      title={buttonDefinition.title}
      className={cx(buttonDefinition.id, "hide-on-ui-hide")}
      data-testid="MediaSlide--quickTagButton"
      onClick={({ toggleSidePanel }) => {
        // The side panel only exists to explain why the tag can't be removed
        if (sidePanel) toggleSidePanel();
        else if (mediaItemHasTag) removeTag(tagId);
        else addTag(tagId);
      }}
      sidePanel={sidePanel}
      config={config}
    />
  );
}

function SettingsForm({ formik }: { formik: ReturnType<typeof useFormik<yup.InferType<typeof configSchema>>> }) {
  const customQuickTagIcons = Object.entries(actionButtonIcons)
    .filter(([key, icon]) => icon.category.includes("tag") || icon.category.includes("general"))
    .map(([key, icon]) => ({
      value: key as ActionButtonIconName,
      label: <ActionButtonIcon iconDefinition={icon.states} state={"inactive"} size="max" />,
    }));
  const { tagId: tagIdError, iconId: iconIdError, ...otherErrors } = formik.errors;
  return (
    <>
      <Form.Group>
        <label htmlFor="tag-id">Tag to add (required)</label>
        <TagIdSelect
          inputId="tag-id"
          onSelect={(tags: Array<{ id: string; name: string }>) => {
            const tag = tags[0] as Tag;
            formik.setFieldValue("tagId", tag?.id);
          }}
          ids={formik.values.tagId ? [formik.values.tagId] : []}
          hoverPlacement="right"
        />
        {formik.touched.tagId && <Form.Control.Feedback type="invalid">{tagIdError}</Form.Control.Feedback>}
      </Form.Group>
      <Form.Group>
        <label htmlFor="button-icon">Action Button Icon</label>
        <IconSelect
          inputId="button-icon"
          value={customQuickTagIcons.find((icon) => icon.value === formik.values.iconId)}
          options={customQuickTagIcons}
          onChange={(newValue: (typeof customQuickTagIcons)[number] | null) =>
            formik.setFieldValue("iconId", newValue && "value" in newValue ? newValue.value : "add-tag")
          }
        />
        {formik.touched.iconId && <Form.Control.Feedback type="invalid">{iconIdError}</Form.Control.Feedback>}
      </Form.Group>
      {Object.keys(otherErrors).length > 0 && (
        <Form.Control.Feedback type="invalid">
          <ul>
            {Object.entries(otherErrors).map(([key, error]) => (
              <li key={key}>{error}</li>
            ))}
          </ul>
        </Form.Control.Feedback>
      )}
    </>
  );
}
