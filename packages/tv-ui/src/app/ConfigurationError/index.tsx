import React, { useState } from "react";
import { Button } from "react-bootstrap";
import { FormattedMessage } from "react-intl";
import { ErrorMessage } from "stash-ui/dist/src/components/Shared/ErrorMessage";

/**
 * Shown in place of the app when Stash's configuration, or Stash TV's own settings in it, couldn't be loaded: Stash's
 * own error message with a button to try again.
 *
 * @see docs/state-and-config.md § "When the settings can't be loaded"
 */
export default function ConfigurationError({
  error,
  unreadable = false,
  onRetry,
}: {
  error: string;
  /** Whether Stash TV's settings were loaded but couldn't be read, which trying again won't fix */
  unreadable?: boolean;
  onRetry: () => Promise<unknown>;
}) {
  const [retrying, setRetrying] = useState(false);

  async function retry() {
    setRetrying(true);
    try {
      await onRetry();
    } finally {
      setRetrying(false);
    }
  }

  return (
    <ErrorMessage
      message={<FormattedMessage id="errors.loading_type" values={{ type: "configuration" }} />}
      error={
        <>
          <p>{error}</p>
          {unreadable && (
            <p>
              Stash TV's saved settings can't be read. They haven't been changed. To start again with the default
              settings, use "Reset all Stash TV settings" in Stash, under Settings → Plugins → Stash TV.
            </p>
          )}
          <Button onClick={retry} disabled={retrying}>
            Retry
          </Button>
        </>
      }
    />
  );
}
