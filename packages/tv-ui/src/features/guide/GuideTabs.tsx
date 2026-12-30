import React, { useRef, useState } from "react";
import cx from "classnames";
import { useResizeObserver } from "../../shared/hooks/useResizeObserver";
import TitlePicker from "../../shared/components/TitlePicker";
import type { GuideScreenId } from "../../base/globalState";
import { GUIDE_SCREENS } from "./guide-screens";

/**
 * The guide's screens, as tabs, or where there isn't room for them all, a title that's a menu of them (a TitlePicker,
 * as the settings' section is)
 */
export function GuideTabs({ activeId, onSelect }: { activeId: GuideScreenId; onSelect: (id: GuideScreenId) => void }) {
  const roomRef = useRef<HTMLDivElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const [collapsed, setCollapsed] = useState(false);
  // The tabs are always laid out, unseen while collapsed, to tell when there's room for them again
  useResizeObserver(
    () => [roomRef.current, tabsRef.current],
    () => {
      if (roomRef.current && tabsRef.current) setCollapsed(tabsRef.current.offsetWidth > roomRef.current.offsetWidth);
    },
  );

  return (
    <div className={cx("screens", { collapsed })} ref={roomRef}>
      <div className="screen-tabs" ref={tabsRef} aria-hidden={collapsed || undefined}>
        {GUIDE_SCREENS.map(({ id, title }) => (
          <button
            type="button"
            key={id}
            className={cx("screen-tab", { active: id === activeId })}
            aria-current={id === activeId || undefined}
            onClick={() => onSelect(id)}
          >
            {title}
          </button>
        ))}
      </div>
      {collapsed && (
        <TitlePicker
          className="screen-picker"
          toggleClassName="h3"
          items={GUIDE_SCREENS}
          activeId={activeId}
          onSelect={onSelect}
          toggleLabel="Choose a page of the guide"
          listLabel="Guide pages"
        />
      )}
    </div>
  );
}
