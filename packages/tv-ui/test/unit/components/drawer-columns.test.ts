import { describe, expect, it } from "vitest";
import { columnCount } from "../../../src/components/settings/SideDrawer/drawer-columns";

/**
 * How many columns the channel filter editor's fields are in.
 *
 * @see docs/channels.md § "Editing a channel's filter"
 */
describe("columnCount", () => {
  it("takes as many columns as the fields need to be seen without scrolling, up to as many as there's room for", () => {
    expect(columnCount({ columns: 1, contentHeight: 500, available: 900, maxColumns: 3 })).toBe(1);
    expect(columnCount({ columns: 1, contentHeight: 1500, available: 900, maxColumns: 3 })).toBe(2);
    expect(columnCount({ columns: 1, contentHeight: 5000, available: 900, maxColumns: 3 })).toBe(3);
  });

  it("stays widened while the fields are as tall, though they'd fit in fewer with the room it gives them", () => {
    // In one column the footer wraps, leaving 941px: two are needed. In two, 982px: one would do, which narrowed it
    // again, and so on
    const widened = { columns: 2, contentHeight: 857 };
    expect(columnCount({ columns: 1, contentHeight: 857, available: 941, maxColumns: 3 })).toBe(2);
    expect(columnCount({ columns: 2, contentHeight: 857, available: 982, maxColumns: 3, widened })).toBe(2);
  });

  it("narrows once the fields are shorter than when it widened, or when there's no longer room", () => {
    const widened = { columns: 2, contentHeight: 857 };
    expect(columnCount({ columns: 2, contentHeight: 700, available: 982, maxColumns: 3, widened })).toBe(1);
    expect(columnCount({ columns: 2, contentHeight: 857, available: 982, maxColumns: 1, widened })).toBe(1);
  });

  it("gives what goes beside the rest a column of its own wherever there's room for more than one", () => {
    // However little the rest is
    expect(columnCount({ columns: 1, contentHeight: 300, besideHeight: 200, available: 900, maxColumns: 4 })).toBe(2);
    // The rest in as many as it needs, then one more
    expect(columnCount({ columns: 1, contentHeight: 1000, besideHeight: 200, available: 900, maxColumns: 4 })).toBe(2);
    expect(columnCount({ columns: 1, contentHeight: 2000, besideHeight: 200, available: 900, maxColumns: 4 })).toBe(4);
    // Up to as many as there's room for
    expect(columnCount({ columns: 1, contentHeight: 5000, besideHeight: 200, available: 900, maxColumns: 3 })).toBe(3);
    // With room for only one, all in it
    expect(columnCount({ columns: 1, contentHeight: 5000, besideHeight: 200, available: 900, maxColumns: 1 })).toBe(1);
  });
});
