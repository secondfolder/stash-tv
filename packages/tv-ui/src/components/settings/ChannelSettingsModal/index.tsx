import React from "react";
import { Form } from "react-bootstrap";
import TvChannelOutlineIcon from "../../../assets/tv-channel-outline.svg?react";
import { ActionButtonIcon } from "../../action-buttons/ActionButtonBase";
import { ConfigItemModal } from "../ConfigItemModal";
import Switch from "../Switch";
import { useMediaItemFilters } from "../../../hooks/useMediaItemFilters";
import { ChannelConfig, channelConfigSchema, getChannelName, getChannelSourceInfo } from "../../channels/channel-config";

type Props = {
  initialChannelConfig: ChannelConfig;
  onClose: () => void;
  onSave: (config: ChannelConfig) => void;
}

/**
 * Editing a channel in the list: whether it's randomised. What it shows isn't changed here: a channel is added from the
 * channel settings' "Other filters", showing the filter it was added from.
 */
export const ChannelSettingsModal = ({ initialChannelConfig, onClose, onSave }: Props) => {
  const { availableSavedFilters, availableSavedFiltersLoading } = useMediaItemFilters()
  const { prefix, name } = getChannelName(initialChannelConfig, availableSavedFilters, availableSavedFiltersLoading)

  return (
    <ConfigItemModal<ChannelConfig>
      className="ChannelSettingsModal"
      operation="edit"
      initialValues={initialChannelConfig}
      schema={channelConfigSchema}
      onClose={onClose}
      onSave={onSave}
      header={<>
        <ActionButtonIcon iconDefinition={TvChannelOutlineIcon} state="inactive" size="small" />
        <span>Edit Channel</span>
      </>}
    >
      {formik => {
        // Channels have a single source for now
        const source = formik.values.sources[0]
        const sourceInfo = source && getChannelSourceInfo(source, availableSavedFilters, availableSavedFiltersLoading)
        return <>
          <Form.Group>
            <span className="channel-name">{prefix}{name}</span>
          </Form.Group>
          {source && <Form.Group>
            {sourceInfo?.sortedRandomly ? (
              <span>Filter sort order is random</span>
            ) : <>
              <Switch
                id="channel-source-randomise"
                checked={source.randomise}
                label="Randomise order"
                onChange={event => formik.setFieldValue("sources[0].randomise", event.target.checked)}
              />
              <Form.Text className="text-muted">Randomise the order of the media in this filter.</Form.Text>
            </>}
          </Form.Group>}
        </>
      }}
    </ConfigItemModal>
  )
}
