import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faHeart } from "@fortawesome/free-solid-svg-icons";
import React from "react";
import { Button, Form } from "react-bootstrap";
import { useTvConfig } from "../../../../store/tvConfig";
import { useGlobalState } from "../../../../store/globalState";

/** The settings panel's Help / Info section: the guide, the shortcut list, the version, and how to donate */
export function HelpSettings() {
  const setTvConfig = useTvConfig(state => state.set);
  const setGlobalState = useGlobalState(state => state.set);

  return <>
    <Form.Group className="inline">
      <Button
        onClick={() => setTvConfig('showGuideOverlay', true)}
      >
        Show Guide
      </Button>
      <Form.Text className="text-muted">Show instructions for using Stash TV.</Form.Text>
    </Form.Group>
    <Form.Group className="inline">
      <Button
        onClick={() => setGlobalState("keyboardShortcutsOpen", true)}
      >
        Show Keyboard Shortcuts
      </Button>
      <Form.Text className="text-muted">Show keyboard shortcuts for Stash TV.</Form.Text>
    </Form.Group>
    <Form.Group>
      <strong>Version:</strong> {import.meta.env.VITE_STASH_TV_VERSION}
    </Form.Group>
    <Form.Group className="inline">
      <p>
        Want to support Stash TV's development?
        You can donate via <a href="https://ko-fi.com/secondfolder" target="_blank" rel="noopener noreferrer">Ko-Fi</a>
        {" "}or <a href="https://github.com/sponsors/secondfolder" target="_blank" rel="noopener noreferrer">GitHub Sponsors</a>. Thanks!
      </p>
      <FontAwesomeIcon icon={faHeart} className="accent-icon large-icon" />
    </Form.Group>
  </>
}
