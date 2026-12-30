import React, { useContext } from "react";
import { MenuShouldScrollIntoViewContext } from "stash-ui/dist/src/components/Shared/FilterSelect";
import RSSelect, {
  type GroupBase,
  type Props as StateManagerProps,
  type CSSObjectWithLabel,
  type ContainerProps,
  type MenuProps,
  type MenuListProps,
} from "react-select";
import { useMedia } from "react-use";
import cx from "classnames";
import "./Select.css";
import { useTvConfig } from "../../../config/tvConfig";

// @ts-expect-error -- why-did-you-render doesn't type this properly but it does consume this
RSSelect.whyDidYouRender = {
  customName: "ReactSelect",
};

type AdditionalProps = {
  expandWidthToFit?: boolean;
};

export type SelectProps<
  Option = unknown,
  IsMulti extends boolean = false,
  Group extends GroupBase<Option> = GroupBase<Option>,
> = StateManagerProps<Option, IsMulti, Group> & AdditionalProps;

// Define Select as a generic function component with explicit type parameters
function Select<Option = unknown, IsMulti extends boolean = false, Group extends GroupBase<Option> = GroupBase<Option>>(
  props: SelectProps<Option, IsMulti, Group>,
): React.ReactElement {
  const { className, expandWidthToFit, styles, ...otherProps } = props;
  const hasTouchScreen = useMedia("(pointer: coarse)");
  // Disabling isSearchable on mobile resolves the issue of keyboard popping up on mobile devices and messing up the layout, particularly when the viewport's rotated
  const isSearchable = props.isSearchable !== undefined ? props.isSearchable : !hasTouchScreen;

  const leftHandedUi = useTvConfig((state) => state.leftHandedUi);
  // Set by containers where scrolling to reveal a menu would do harm, e.g. action button side panels
  const menuShouldScrollIntoView = useContext(MenuShouldScrollIntoViewContext);

  // We use the "react-select" class name so that stash styles are applied and we use menuPortalTarget to render the
  // menu outside of it's parent container so the dropdown is not cut off by overflow hidden/scrolled parents.
  return (
    <RSSelect
      className={cx("Select", "react-select", className)}
      styles={{
        ...styles,
        // Lift the focused select (and so its open menu) above neighbouring elements with their own z-index, like
        // Bootstrap's input group buttons, when the menu isn't portalled. Stash's selects do the same.
        container: (provided: CSSObjectWithLabel, state: ContainerProps<Option, IsMulti, Group>) => {
          const lifted = { ...provided, zIndex: state.isFocused ? 10 : provided.zIndex };
          return styles?.container ? styles.container(lifted, state) : lifted;
        },
        menu: (provided: CSSObjectWithLabel, state: MenuProps<Option, IsMulti, Group>) => ({
          ...(expandWidthToFit
            ? {
                maxWidth: "calc(var(--x-unit-small) * 90)",
                minWidth: "max-content",
                ...(leftHandedUi ? { left: 0 } : { right: 0 }),
              }
            : {}),
          ...(styles?.menu ? styles.menu(provided, state) : provided),
        }),
        menuList: (provided: CSSObjectWithLabel, state: MenuListProps<Option, IsMulti, Group>) => ({
          ...(expandWidthToFit
            ? {
                scrollbarGutter: "stable",
              }
            : {}),
          ...(styles?.menuList ? styles.menuList(provided, state) : provided),
        }),
      }}
      classNamePrefix="react-select"
      isSearchable={isSearchable}
      classNames={{
        menu: (state) => (state.placement === "top" ? "menu-above" : "menu-below"),
      }}
      menuPortalTarget={document.body}
      menuPosition="fixed"
      menuShouldScrollIntoView={menuShouldScrollIntoView}
      {...otherProps}
    />
  );
}

// Export with proper generic signature for TypeScript
export default Select as <
  Option = unknown,
  IsMulti extends boolean = false,
  Group extends GroupBase<Option> = GroupBase<Option>,
>(
  props: SelectProps<Option, IsMulti, Group>,
) => React.ReactElement;
