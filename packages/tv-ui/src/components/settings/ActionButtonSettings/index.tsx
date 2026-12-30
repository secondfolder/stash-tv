import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faThumbtack, faTrashCan, faPenToSquare } from "@fortawesome/free-solid-svg-icons";
import React, { useMemo, useState } from "react";
import { Button, Form } from "react-bootstrap";
import cx from "classnames";
import objectHash from "object-hash";
import { getLogger } from "@logtape/logtape";
import { Arrow90degRight, ArrowLeft, Folder } from "react-bootstrap-icons";
import { useTvConfig } from "../../../store/tvConfig";
import { AddConfigItemButton, ConfigList, ConfigListItem } from "../ConfigList";
import { generateConfigId } from "../../../helpers/config-ids";
import { ActionButtonSettingsModal } from "../ActionButtonSettingsModal";
import { ActionButtonIcon, ActionButtonTitle } from "../../action-buttons/ActionButtonBase";
import { type ActionButtonConfig, allButtonDefinition, getActionButtonDefinition } from "../../action-buttons/buttons";
import { createNewActionButtonConfig } from "../../action-buttons/action-button-config";
import type { ActionButtonStackConfig } from "../../action-buttons/ActionButtonStack";
import { InfoButton } from "../InfoButton";
import { useShallow } from "zustand/react/shallow";

/**
 * The action button stack's editor: which buttons it has, their order, pinning, folders, and each button's options.
 *
 * @see docs/action-buttons.md § "Settings Integration"
 */
export function ActionButtonSettings() {
  const logger = getLogger(["stash-tv", "ActionButtonSettings"]);
  const {
    actionButtonStackConfig,
    set: setTvConfig,
    setToDefault: setDefaultAppSetting,
    getDefault: getDefaultAppSetting,
  } = useTvConfig(
    useShallow((state) => ({
      actionButtonStackConfig: state.actionButtonStackConfig,
      set: state.set,
      setToDefault: state.setToDefault,
      getDefault: state.getDefault,
    })),
  );

  const actionButtonStackConfigIsDefault = useMemo(() => {
    const defaultConfig = getDefaultAppSetting("actionButtonStackConfig");
    const hashOptions: objectHash.NormalOption = { excludeKeys: (key) => ["id"].includes(key) };
    return objectHash(actionButtonStackConfig, hashOptions) === objectHash(defaultConfig, hashOptions);
  }, [getDefaultAppSetting, actionButtonStackConfig]);

  // The button whose options are being edited in the modal
  const [actionButtonDraft, setActionButtonDraft] = useState<ActionButtonConfig | null>(null);

  const isInActionButtonStack = (actionButton: ActionButtonConfig) =>
    actionButtonStackConfig.some(
      (config) =>
        config.id === actionButton.id ||
        (config.type === "folder" && config.contents.some((button) => button.id === actionButton.id)),
    );

  const saveActionButtonDraft = (actionButton: ActionButtonConfig) => {
    if (isInActionButtonStack(actionButton)) {
      // The button may be at the top level or inside a folder
      setTvConfig(
        "actionButtonStackConfig",
        actionButtonStackConfig.map((config) => {
          if (config.id === actionButton.id) return actionButton;
          if (config.type === "folder") {
            return {
              ...config,
              contents: config.contents.map((button) => (button.id === actionButton.id ? actionButton : button)),
            };
          }
          return config;
        }),
      );
    } else {
      setTvConfig("actionButtonStackConfig", [...actionButtonStackConfig, { ...actionButton, id: generateConfigId() }]);
    }
  };

  const addableActionButtons = allButtonDefinition
    .map((definition) => {
      return {
        definition,
        isRepeatable: "isRepeatable" in definition && definition.isRepeatable,
        add() {
          const options = {
            includeMarkerDefaults: false,
          };
          if (
            definition.id === "create-marker" &&
            actionButtonStackConfig.some((config) => config.type === "button" && config.buttonType === "create-marker")
          ) {
            options.includeMarkerDefaults = true;
          }
          const config = createNewActionButtonConfig(definition.id, options);

          const buttonDefinition = getActionButtonDefinition(definition.id);

          if ("settings" in buttonDefinition.components) {
            setActionButtonDraft(config);
          } else {
            setTvConfig("actionButtonStackConfig", [...actionButtonStackConfig, config]);
          }
        },
      };
    })
    // Exclude singleton button types that are already displayed
    .filter(
      (actionButton) =>
        !actionButtonStackConfig.some(
          (config) =>
            (config.type === "button" && config.buttonType === actionButton.definition.id) ||
            (config.type === "folder" &&
              config.contents.some(
                (config) => config.type === "button" && config.buttonType === actionButton.definition.id,
              )),
        ) || actionButton.isRepeatable,
    );

  const editableActionButtonStackConfig = useMemo(
    () =>
      actionButtonStackConfig
        .toReversed()
        .map((item) => {
          if (item.type === "folder") {
            return {
              ...item,
              contents: item.contents.toReversed(),
            };
          }
          return item;
        })
        .toSorted((a, b) => (a.pinned ? 1 : 0) - (b.pinned ? 1 : 0)),
    [actionButtonStackConfig],
  );
  const updateEditableActionButtonStackConfig = (newConfig: ActionButtonStackConfig[]) => {
    newConfig = newConfig.toReversed().map((item) => {
      if (item.type === "folder") {
        return {
          ...item,
          contents: item.contents.toReversed(),
        };
      }
      return item;
    });
    const indexOfFirstNonPinned = newConfig.findIndex((config) => !config.pinned);
    newConfig = newConfig
      // If we move any pinned config items above a non-pinned one, unpin it.
      .map((config, index) => ({
        ...config,
        pinned: config.pinned && (indexOfFirstNonPinned === -1 || index < indexOfFirstNonPinned),
      }));
    setTvConfig("actionButtonStackConfig", newConfig);
  };

  return (
    <>
      {actionButtonDraft && (
        <ActionButtonSettingsModal
          initialActionButtonConfig={actionButtonDraft}
          operation={isInActionButtonStack(actionButtonDraft) ? "edit" : "add"}
          onClose={() => setActionButtonDraft(null)}
          onSave={(config) => {
            saveActionButtonDraft(config);
            setActionButtonDraft(null);
          }}
        />
      )}
      <Form.Group className="ActionButtonSettings">
        <label>Action Buttons</label>

        <ConfigList<ActionButtonStackConfig>
          className="action-button-list"
          items={editableActionButtonStackConfig}
          onItemsOrderChange={updateEditableActionButtonStackConfig}
          nestingKey="contents"
          renderItem={({
            item,
            items,
            getDragHandleProps,
            nestedChildren,
            currentNestingParent,
            previousNestingParent,
            updateList,
          }) => {
            const configType = item.type;
            if (item.type === "folder") {
              return (
                <ConfigListItem
                  className="folder"
                  dragHandleProps={getDragHandleProps({ className: "drag-handle" })}
                  icon={<ActionButtonIcon iconDefinition={Folder} state="inactive" size="small" />}
                  title="Folder"
                  controls={
                    <Button
                      variant="link"
                      className={cx("hide-button", "muted")}
                      onClick={() => updateList(items.filter((listItem) => listItem !== item))}
                    >
                      <FontAwesomeIcon icon={faTrashCan} />
                    </Button>
                  }
                >
                  {!item.contents.length && (
                    <div className="text-muted instructions">
                      (click <Arrow90degRight /> on items below to add to folder)
                    </div>
                  )}
                  {nestedChildren}
                </ConfigListItem>
              );
            } else if (item.type !== "button") {
              item satisfies never;
              logger.error(`Unsupported action button config type ${configType}`, { item });
              return null;
            }
            const buttonDefinition = getActionButtonDefinition(item.buttonType);
            if (!buttonDefinition) {
              logger.error(`No button definition found for action button config type ${item.buttonType}`, { item });
              return null;
            }

            const dragHandleProps = getDragHandleProps({ className: "drag-handle" });
            const isDeletable = item.buttonType !== "settings";
            const isPinnable = !currentNestingParent;
            const isInsideFolder = currentNestingParent;
            const canAddToFolder =
              previousNestingParent && item.buttonType !== "settings" && item.buttonType !== "ui-visibility";

            return (
              <ConfigListItem
                dragHandleProps={items.length > 1 ? dragHandleProps : undefined}
                icon={
                  <ActionButtonIcon
                    iconDefinition={buttonDefinition.icon}
                    state="inactive"
                    size="small"
                    config={item}
                  />
                }
                title={<ActionButtonTitle title={buttonDefinition.title} state="inactive" config={item} />}
                controls={
                  <>
                    {"info" in buttonDefinition && buttonDefinition.info && (
                      <InfoButton className="button-info" label="About this button">
                        <ActionButtonInfo info={buttonDefinition.info} config={item} />
                      </InfoButton>
                    )}
                    {"settings" in buttonDefinition.components && (
                      <Button
                        variant="link"
                        className={cx("settings", "muted")}
                        onClick={() => setActionButtonDraft(item)}
                        aria-label="Edit button settings"
                      >
                        <FontAwesomeIcon icon={faPenToSquare} />
                      </Button>
                    )}
                    {canAddToFolder && (
                      <Button
                        variant="link"
                        className={cx("add-to-folder", "muted")}
                        onClick={() =>
                          updateEditableActionButtonStackConfig(
                            editableActionButtonStackConfig
                              .map((config) => {
                                if (config === previousNestingParent && config.type === "folder") {
                                  return {
                                    ...config,
                                    contents: [...config.contents, item],
                                  };
                                } else if (config === item) {
                                  return null;
                                }
                                return config;
                              })
                              .filter((v): v is Exclude<typeof v, null> => v !== null),
                          )
                        }
                      >
                        <Arrow90degRight />
                      </Button>
                    )}
                    {isDeletable && (
                      <Button
                        variant="link"
                        className={cx("hide-button", "muted")}
                        onClick={() => updateList(items.filter((listItem) => listItem !== item))}
                      >
                        <FontAwesomeIcon icon={faTrashCan} />
                      </Button>
                    )}
                    {isInsideFolder && (
                      <Button
                        variant="link"
                        className={cx("remove-from-folder", "muted")}
                        onClick={() =>
                          updateEditableActionButtonStackConfig(
                            editableActionButtonStackConfig.flatMap((config) => {
                              if (config.type === "folder" && config.contents.some((config) => config === item)) {
                                return [
                                  {
                                    ...config,
                                    contents: config.contents.filter((config) => config !== item),
                                  },
                                  item,
                                ];
                              }
                              return config;
                            }),
                          )
                        }
                      >
                        <ArrowLeft />
                      </Button>
                    )}
                    {isPinnable && (
                      <Button
                        variant="link"
                        className={cx("pin-button", { muted: !item.pinned })}
                        onClick={() => {
                          const updatedConfig = editableActionButtonStackConfig.map((config) =>
                            config.type === "button" && config.id === item.id
                              ? { ...config, pinned: !config.pinned }
                              : config,
                          );
                          // Ensure all pinned config is at the bottom
                          updateEditableActionButtonStackConfig([
                            ...updatedConfig.filter((config) => !config.pinned),
                            ...updatedConfig.filter((config) => config.pinned),
                          ]);
                        }}
                      >
                        <FontAwesomeIcon icon={faThumbtack} />
                      </Button>
                    )}
                  </>
                }
              />
            );
          }}
          getItemKey={(item) => item.id}
        />
        <div className="form-subgroup">
          {addableActionButtons.map((actionButton) => (
            <AddConfigItemButton
              key={actionButton.definition.id}
              className="add-action-button"
              onClick={() => actionButton.add()}
              icon={<ActionButtonIcon iconDefinition={actionButton.definition.icon} state="inactive" size="small" />}
              title={<ActionButtonTitle title={actionButton.definition.title} state="inactive" />}
            />
          ))}
          <AddConfigItemButton
            className="add-folder"
            onClick={() =>
              setTvConfig("actionButtonStackConfig", [
                ...actionButtonStackConfig,
                { id: generateConfigId(), type: "folder", pinned: false, contents: [] },
              ])
            }
            icon={<ActionButtonIcon iconDefinition={Folder} state="inactive" size="small" />}
            title={<ActionButtonTitle title="New Folder" state="inactive" />}
          />
        </div>
        {!actionButtonStackConfigIsDefault && (
          <div className="inline form-subgroup">
            <Button variant="outline-warning" onClick={() => setDefaultAppSetting("actionButtonStackConfig")}>
              Reset to default
            </Button>
          </div>
        )}
        <Form.Text className="text-muted">
          Pinning buttons stops them from being pushed off screen when the window is not tall enough to show them all
          without scrolling.
        </Form.Text>
      </Form.Group>
    </>
  );
}

/** A button's info (see `ActionButtonDefinitionInput["info"]`), for its settings */
function ActionButtonInfo({
  info,
  config,
}: {
  info: string | React.FC<{ config?: Record<string, unknown> }>;
  config: Record<string, unknown>;
}) {
  if (typeof info === "string") return <>{info}</>;
  const Info = info;
  return <Info config={config} />;
}
