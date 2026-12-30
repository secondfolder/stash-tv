import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faHeart } from "@fortawesome/free-solid-svg-icons";
import React from "react";
import { Button, Form } from "react-bootstrap";
import { openGuide } from "../../../../features/guide/open-guide";
import { isDemo } from "../../../../base/constants/demo";
import { CREDITS_URL, INSTALL_URL, resetDemo } from "../../../../helpers/demo";

/** The settings panel's Help / Info section: the guide, the shortcut list, resetting the website's demo (only there), the version, and how to donate */
export function HelpSettings() {
  return (
    <>
      <Form.Group className="inline">
        <Button onClick={() => openGuide()}>Show Guide</Button>
        <Form.Text className="text-muted">Show instructions for using Stash TV.</Form.Text>
      </Form.Group>
      <Form.Group className="inline">
        <Button onClick={() => openGuide("shortcuts")}>Show Keyboard Shortcuts</Button>
        <Form.Text className="text-muted">Show keyboard shortcuts for Stash TV.</Form.Text>
      </Form.Group>
      {isDemo && (
        <>
          <Form.Group className="DemoInfo">
            <p>
              This is a demo of Stash TV, a plugin for{" "}
              <a href="https://stashapp.cc" target="_blank" rel="noopener noreferrer">
                Stash
              </a>
              , with a small library of its own. To use it with your own library,{" "}
              <a href={INSTALL_URL} target="_blank" rel="noopener noreferrer">
                install Stash TV
              </a>
              . The videos are clips from Creative Commons films: <a href={CREDITS_URL}>credits</a>.
            </p>
          </Form.Group>
          <Form.Group className="inline">
            <Button variant="warning" onClick={() => void resetDemo()}>
              Reset Demo
            </Button>
            <Form.Text className="text-muted">
              Put the demo back as it was on your first visit: its channels, settings and changes to its library.
            </Form.Text>
          </Form.Group>
        </>
      )}
      <Form.Group>
        <strong>Version:</strong> {import.meta.env.VITE_STASH_TV_VERSION}
      </Form.Group>
      <Form.Group className="inline">
        <p>
          Want to support Stash TV's development? You can donate via{" "}
          <a href="https://ko-fi.com/secondfolder" target="_blank" rel="noopener noreferrer">
            Ko-Fi
          </a>{" "}
          or{" "}
          <a href="https://github.com/sponsors/secondfolder" target="_blank" rel="noopener noreferrer">
            GitHub Sponsors
          </a>
          . Thanks!
        </p>
        <FontAwesomeIcon icon={faHeart} className="accent-icon large-icon" />
      </Form.Group>
    </>
  );
}
