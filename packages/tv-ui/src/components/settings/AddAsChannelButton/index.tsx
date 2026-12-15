import React, { useState } from "react";
import { Button } from "react-bootstrap";
import { PlusLg } from "react-bootstrap-icons";
import * as GQL from "stash-ui/dist/src/core/generated-graphql";
import { useFindSavedFilters } from "stash-ui/dist/src/core/StashService";
import { needsNameToSave, useChannelFilterSaving } from "../../../hooks/useChannelFilterSaving";
import { ChannelConfig } from "../../channels/channel-config";
import { useFeedback } from "../../FeedbackOverlay";
import { SaveAsNewDialog } from "../SaveAsNewDialog";

/**
 * A temporary channel's + in the channel settings, saving it (`saveTemporaryChannel()`), so it moves to the saved
 * channels. A filter of its own is saved to Stash as a new filter, under its name, or one asked for if that won't do
 * (see `needsNameToSave()`). One limited to hand-picked scenes (a queue from Stash) can't be: a Stash filter can't say which.
 *
 * @see docs/channels.md § "Temporary channels"
 */
export function AddAsChannelButton({ channel }: { channel: ChannelConfig }) {
  const { saveTemporaryChannel } = useChannelFilterSaving()
  const source = channel.sources[0]
  const ownFilter = source?.type === "temporary-filter" ? source.filter : undefined
  const { data } = useFindSavedFilters(ownFilter?.mode ?? GQL.FilterMode.Scenes)
  const [naming, setNaming] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()
  const handPicked = !!ownFilter?.scene_ids

  async function add(name?: string) {
    setSaving(true)
    setError(undefined)
    try {
      await saveTemporaryChannel(channel, name)
      setNaming(false)
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught)
      // Said in the dialog if it's open, or over the feed
      if (naming) setError(message)
      else useFeedback.getState().setFeedback(`Couldn't add the channel: ${message}`, { displayDuration: 5000 })
    } finally {
      setSaving(false)
    }
  }

  return <>
    <Button
      variant="link"
      className="add-as-channel"
      aria-label="Save channel"
      title={handPicked
        ? "A queue of hand-picked scenes can't be saved as a Stash filter, so can't be added as a channel"
        : ownFilter ? "Save channel, saving its filter to Stash" : "Save channel"}
      disabled={saving || handPicked}
      onClick={() => {
        if (ownFilter && needsNameToSave(ownFilter.name, data?.findSavedFilters ?? [])) setNaming(true)
        else void add(ownFilter?.name.trim())
      }}
    >
      {/* As the "Add channel" dialog's + is */}
      <PlusLg className="bold-icon" />
    </Button>
    {naming && ownFilter && (
      <SaveAsNewDialog
        initialName={ownFilter.name}
        saving={saving}
        error={error}
        onClose={() => {
          setNaming(false)
          setError(undefined)
        }}
        onSave={name => void add(name)}
      />
    )}
  </>
}
