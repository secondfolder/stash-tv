import { create } from "zustand";
import { useGlobalState } from "../../../base/globalState";
import { type TypedActions, typedActions } from "../../../base/typed-actions";
import type { SceneInfoEditorPillContent, SceneInfoFieldOptionsConfig, SceneInfoLayout } from "./scene-info-config";

/**
 * The scene info panel's editor: shared by every slide, as each has a panel of its own.
 *
 * @see docs/scene-info-panel.md § "Customising the panel"
 */
type SceneInfoEditorState = {
  /**
   * The scene info panel's layout and field options being edited, or null when they aren't. Shared so editing survives
   * moving to another slide
   */
  draft: { layout: SceneInfoLayout; fieldOptions: SceneInfoFieldOptionsConfig } | null;
  /** What the scene info panel's editor's pills show. Shared, like the draft, so it's kept moving to another slide */
  pillContent: SceneInfoEditorPillContent;
};

const defaults = {
  draft: null,
  pillContent: "names",
} satisfies SceneInfoEditorState;

export const useSceneInfoEditorState = create<
  SceneInfoEditorState & TypedActions<SceneInfoEditorState, typeof defaults>
>()((set, get) => ({
  ...defaults,
  ...typedActions<SceneInfoEditorState, typeof defaults>({
    set,
    get,
    defaults,
    canSet: () => useGlobalState.getState().tvConfigLoaded,
  }),
}));
