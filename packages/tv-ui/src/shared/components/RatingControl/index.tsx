import React from "react";
import { useConfigurationContext } from "stash-ui/dist/src/hooks/Config";
import { defaultRatingSystemOptions, RatingSystemType } from "stash-ui/dist/src/utils/rating";
import { RatingSystem, type RatingSystemProps } from "stash-ui/wrappers/components/shared/RatingSystem";
import { RatingSlider } from "./RatingSlider";

/**
 * Sets a rating, in the rating system chosen in Stash: with Stash's stars, or for its decimal one, our slider
 * beside a number box where Stash has only the box.
 */
export function RatingControl(props: RatingSystemProps) {
  const { configuration } = useConfigurationContext();
  const { type } = configuration?.ui.ratingSystemOptions ?? defaultRatingSystemOptions;
  if (type !== RatingSystemType.Decimal) return <RatingSystem {...props} />;
  return <RatingSlider value={props.value ?? null} onSetRating={props.onSetRating} disabled={props.disabled} />;
}
