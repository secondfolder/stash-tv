import React, { useEffect, useState } from "react";
import cx from "classnames";
import type { CriterionValue, ModifierCriterion } from "stash-ui/dist/src/models/list-filter/criteria/criterion";
import Slider from "../../../shared/components/controls/slider";

type Props = {
  criterion: ModifierCriterion<CriterionValue>;
  onValueChanged: (value: string) => void;
};

/**
 * A resolution as a slider along Stash's resolutions, smallest to largest (with the modifier, e.g. "greater than"), in
 * place of Stash's radio buttons. Unset, its thumb is faded and it says "any"; dragging it, or pressing it, sets it.
 * While it's dragged, only what it shows changes: the filter changes once it's let go, so the feed doesn't reload for
 * every resolution passed on the way.
 *
 * @see docs/channels.md § "Editing a channel's filter"
 */
export function ResolutionSlider({ criterion, onValueChanged }: Props) {
  const { options = [] } = criterion.modifierCriterionOption();
  const resolutions = options.map((option) => option.toString());
  const set = !!criterion.value;
  const savedIndex = Math.max(0, resolutions.indexOf(String(criterion.value)));
  // Where it's being dragged to, until it's let go
  const [draggedIndex, setDraggedIndex] = useState<number>();
  // Once the filter's changed (by letting go, or otherwise, e.g. reverted), it shows the filter's resolution again
  // biome-ignore lint/correctness/useExhaustiveDependencies: the filter's resolution changing is what resets it
  useEffect(() => setDraggedIndex(undefined), [criterion.value]);
  const shownIndex = draggedIndex ?? savedIndex;
  const commit = (index: number) => {
    setDraggedIndex(undefined);
    onValueChanged(resolutions[index]);
  };
  const unset = !set && draggedIndex === undefined;
  return (
    <div className="resolution-slider">
      <span className={cx("resolution-value", { "text-muted": unset })}>
        {set || draggedIndex !== undefined ? resolutions[shownIndex] : "any"}
      </span>
      <Slider
        min={0}
        max={resolutions.length - 1}
        step={1}
        marks
        value={[shownIndex]}
        thumbLabel="Resolution"
        unset={unset}
        onValueChange={([next]) => setDraggedIndex(next)}
        // Once let go (or stepped with the keyboard)
        onValueCommit={([next]) => commit(next)}
        // Let go where it was pressed, it's not committed (the value didn't change), but an unset field is set to it
        onPointerUp={() => {
          if (!set) commit(shownIndex);
        }}
      />
    </div>
  );
}
