import React from "react";
import { Button } from "react-bootstrap";
import { LoadingIndicator } from "stash-ui/wrappers/components/shared/LoadingIndicator";
import { useFeedPositionFailed } from "../../../hooks/useMediaItems";
import "./FeedPlaceholder.scss";

/**
 * Stands in for a slide whose item isn't loaded yet, e.g. after jumping to a part of the feed not fetched before.
 *
 * @see docs/media-loading.md § "A feed with gaps"
 */
const FeedPlaceholder: React.FC<{ index: number; style: React.CSSProperties; onRetry: () => void }> = ({
  index,
  style,
  onRetry,
}) => {
  const failed = useFeedPositionFailed(index);
  return (
    <div className="FeedPlaceholder" data-index={index} data-testid="FeedPlaceholder" style={style}>
      {failed ? (
        <div className="load-failed">
          <p>Couldn't load this part of the feed.</p>
          <Button variant="secondary" onClick={onRetry}>
            Try again
          </Button>
        </div>
      ) : (
        <LoadingIndicator message="" />
      )}
    </div>
  );
};

export default FeedPlaceholder;
