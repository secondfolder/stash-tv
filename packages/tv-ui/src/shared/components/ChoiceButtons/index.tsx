import React, { type ReactNode } from "react";
import { Button, ButtonGroup } from "react-bootstrap";

/** A choice's button: its text, or something else (e.g. an icon) with a name for screen readers (and as its tooltip) */
export type ChoiceLabel = string | { content: ReactNode; name: string };

/**
 * A row of buttons for choosing one of a few options, the chosen one highlighted: for a setting with a handful of
 * choices, which a dropdown would hide. Labelled by the element with `labelledBy`'s id.
 */
export function ChoiceButtons<Choice extends string>({
  choices,
  value,
  onChange,
  labelledBy,
}: {
  choices: Record<Choice, ChoiceLabel>;
  value: Choice | undefined;
  onChange: (choice: Choice) => void;
  labelledBy: string;
}) {
  return (
    <ButtonGroup aria-labelledby={labelledBy}>
      {(Object.entries(choices) as [Choice, ChoiceLabel][]).map(([choice, label]) => {
        const active = choice === value;
        return (
          <Button
            key={choice}
            variant={active ? "primary" : "secondary"}
            active={active}
            aria-pressed={active}
            aria-label={typeof label === "string" ? undefined : label.name}
            title={typeof label === "string" ? undefined : label.name}
            onClick={() => onChange(choice)}
          >
            {typeof label === "string" ? label : label.content}
          </Button>
        );
      })}
    </ButtonGroup>
  );
}
