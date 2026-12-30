import React, { useId, useState } from "react";
import { Button, Form, Modal } from "react-bootstrap";
import type { SaveAsNewOutcome } from "../../../hooks/useChannelFilterSaving";

export type SaveAsNewDialogProps = {
  initialName: string;
  /** The name of the Stash filter the channel shows, if it shows one, which it can keep showing */
  savedFilterName?: string;
  saving: boolean;
  error?: string;
  onClose: () => void;
  onSave: (name: string, outcome: SaveAsNewOutcome) => void;
};

/**
 * Naming a filter saved as a new one in Stash, and for a channel showing a Stash filter, whether the channel then shows
 * the new one or keeps showing its own: from the filter editor's "Save as new filter", and when an unadded channel's +
 * adds it to the list. Asked only when the filter's own name won't do (see `needsNameToSave()`).
 *
 * @see docs/channels.md § "Saving"
 */
export function SaveAsNewDialog({
  initialName,
  savedFilterName,
  saving,
  error,
  onClose,
  onSave,
}: SaveAsNewDialogProps) {
  const [name, setName] = useState(initialName === savedFilterName ? `${initialName} (copy)` : initialName);
  const [outcome, setOutcome] = useState<SaveAsNewOutcome>("switch");
  const nameId = useId();
  return (
    <Modal show onHide={onClose} className="SaveAsNewDialog" centered>
      <Form
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim()) onSave(name.trim(), outcome);
        }}
      >
        <Modal.Header closeButton>
          <Modal.Title>Save as a new filter</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <Form.Group>
            <Form.Label htmlFor={nameId}>Name</Form.Label>
            <Form.Control
              id={nameId}
              className="btn-secondary"
              value={name}
              autoFocus
              onChange={(e) => setName(e.target.value)}
            />
          </Form.Group>
          {savedFilterName !== undefined && (
            <Form.Group>
              <Form.Check
                type="radio"
                id={`${nameId}-switch`}
                checked={outcome === "switch"}
                onChange={() => setOutcome("switch")}
                label="Show the new filter in this channel"
              />
              <Form.Check
                type="radio"
                id={`${nameId}-add`}
                checked={outcome === "add"}
                onChange={() => setOutcome("add")}
                label={`Keep showing “${savedFilterName}”, and add the new filter as a channel`}
              />
            </Form.Group>
          )}
          {error && <Form.Text className="text-danger">Couldn't save: {error}</Form.Text>}
        </Modal.Body>
        <Modal.Footer>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" disabled={!name.trim() || saving}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </Modal.Footer>
      </Form>
    </Modal>
  );
}
