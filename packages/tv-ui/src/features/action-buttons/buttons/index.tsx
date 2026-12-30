import type { ReactNode } from "react";
import type { ActionButtonIcon } from "../icons";
import type { ActionButtonOptions } from "../action-button-config";
import type * as GQL from "stash-ui/dist/src/core/generated-graphql";
import type { MediaItem } from "../../../shared/helpers/mediaItem";
import type * as yup from "yup";
import type { useFormik } from "formik";
import { buttonDefinition as castButtonDefinition } from "./CastActionButton";
import { buttonDefinition as changeChannelButtonDefinition } from "./ChangeChannelActionButton";
import { buttonDefinition as createMarkerButtonDefinition } from "./CreateMarkerActionButton";
import { buttonDefinition as deleteMediaItemButtonDefinition } from "./DeleteMediaItemActionButton";
import { buttonDefinition as editTagsButtonDefinition } from "./EditTagsActionButton";
import { buttonDefinition as endPositionButtonDefinition } from "./EndPositionActionButton";
import { buttonDefinition as fullscreenButtonDefinition } from "./FullscreenActionButton";
import { buttonDefinition as loopButtonDefinition } from "./LoopActionButton";
import { buttonDefinition as oCounterButtonDefinition } from "./OCounterActionButton";
import { buttonDefinition as pictureInPictureButtonDefinition } from "./PictureInPictureActionButton";
import { buttonDefinition as playbackRateButtonDefinition } from "./PlaybackRateActionButton";
import { buttonDefinition as quickTagButtonDefinition } from "./QuickTagActionButton";
import { buttonDefinition as rateSceneButtonDefinition } from "./RateSceneActionButton";
import { buttonDefinition as resolutionButtonDefinition } from "./ResolutionActionButton";
import { buttonDefinition as rotateButtonDefinition } from "./RotateActionButton";
import { buttonDefinition as searchButtonDefinition } from "./SearchActionButton";
import { buttonDefinition as setOrganizedButtonDefinition } from "./SetOrganizedActionButton";
import { buttonDefinition as settingsButtonDefinition } from "./SettingsActionButton";
import { buttonDefinition as showSceneInfoButtonDefinition } from "./ShowSceneInfoActionButton";
import { buttonDefinition as startPositionButtonDefinition } from "./StartPositionActionButton";
import { buttonDefinition as subtitlesButtonDefinition } from "./SubtitlesActionButton";
import { buttonDefinition as timelineFramesButtonDefinition } from "./TimelineFramesActionButton";
import { buttonDefinition as uiVisibilityButtonDefinition } from "./UiVisibilityActionButton";
import { unknownActionButtonDefinition } from "./UnknownActionButton";
import { buttonDefinition as volumeButtonDefinition } from "./VolumeActionButton";
import { buttonDefinition as zoomButtonDefinition } from "./ZoomActionButton";

type ActionButtonProps = {
  config: Record<string, any>;
  scene: GQL.SceneDataFragment;
  mediaItem: MediaItem;
  sceneInfoOpen: boolean;
  setSceneInfoOpen: (open: boolean) => void;
  onMediaItemDeleted?: () => void;
};

export type ActionButtonDefinitionInput<Config extends Record<string, unknown> = Record<string, unknown>> = {
  id: string;
  /**
   * `config` can be undefined because `ActionButtonTitle` may render titles for
   * button definitions that are not instantiated as real buttons yet. For example,
   * the settings list of addable action buttons has no per-button config.
   */
  title: Record<string, string> | React.FC<{ state: string; config?: Config }>;
  icon: ActionButtonIcon;
  components: {
    button: (props: ActionButtonProps) => ReactNode;
    settings?: (props: { formik: ReturnType<typeof useFormik<Config>> }) => ReactNode;
  };
  configSchema: yup.AnyObjectSchema;
  /**
   * A new button's options, for one that has some. `alreadyInStack` is whether the stack has a button of this type
   * already (for a repeatable one).
   */
  newButtonOptions?: (context: { alreadyInStack: boolean }) => ActionButtonOptions<Config>;
  /** Whether it can be added to the stack more than once. Not unless it says so */
  isRepeatable?: boolean;
  /** Whether it can be removed from the stack. It can unless it says not, for a button that must stay reachable */
  isDeletable?: boolean;
  /** Whether it can be put in a folder. It can unless it says not, for a button that must stay reachable */
  canBeInFolder?: boolean;
  /**
   * What isn't obvious about the button, e.g. what holding it does or when it's hidden, shown by its ⓘ in the settings
   * (see docs/action-buttons.md § "Button info"). A component for info that depends on the button's settings.
   */
  info?: string | React.FC<{ config?: Record<string, unknown> }>;
};

/** A button's definition, whichever button it is (`any`, as each one's settings form takes only its own config) */
export type AnyActionButtonDefinition = ActionButtonDefinitionInput<any>;

export const allButtonDefinition = [
  changeChannelButtonDefinition,
  createMarkerButtonDefinition,
  deleteMediaItemButtonDefinition,
  editTagsButtonDefinition,
  rotateButtonDefinition,
  fullscreenButtonDefinition,
  zoomButtonDefinition,
  loopButtonDefinition,
  oCounterButtonDefinition,
  quickTagButtonDefinition,
  rateSceneButtonDefinition,
  resolutionButtonDefinition,
  settingsButtonDefinition,
  showSceneInfoButtonDefinition,
  subtitlesButtonDefinition,
  uiVisibilityButtonDefinition,
  setOrganizedButtonDefinition,
  playbackRateButtonDefinition,
  volumeButtonDefinition,
  startPositionButtonDefinition,
  endPositionButtonDefinition,
  pictureInPictureButtonDefinition,
  castButtonDefinition,
  searchButtonDefinition,
  timelineFramesButtonDefinition,
] as const;

export type ActionButtonDefinition = (typeof allButtonDefinition)[number];

export type ActionButtonConfig = yup.InferType<ActionButtonDefinition["configSchema"]>;

/**
 * Looks up a button definition by its button type. The type comes from untrusted
 * persisted config — e.g. stack config saved by a different (possibly newer) Stash TV
 * instance connected to the same Stash server — so unknown types return an
 * {@link unknownActionButtonDefinition} fallback instead of throwing, keeping the app
 * rendering.
 */
export function getActionButtonDefinition(type: string): AnyActionButtonDefinition {
  const definitions: readonly AnyActionButtonDefinition[] = allButtonDefinition;
  return definitions.find((definition) => definition.id === type) ?? unknownActionButtonDefinition;
}
