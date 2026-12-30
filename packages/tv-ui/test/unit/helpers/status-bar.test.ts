import { describe, expect, it } from "vitest";
import { drawsBehindStatusBar } from "../../../src/helpers/status-bar";

const iPhone = (browser: string) =>
  `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${browser}`;

/** @see docs/state-and-config.md § "Behind the status bar" */
describe("drawsBehindStatusBar", () => {
  it.each([
    ["Safari 27", iPhone("Version/27.3 Mobile/15E148 Safari/604.1"), true],
    ["Safari 26", iPhone("Version/26.0 Mobile/15E148 Safari/604.1"), true],
    ["Safari 18, whose status bar is solid", iPhone("Version/18.7 Mobile/15E148 Safari/604.1"), false],
    ["Chrome on an iPhone", iPhone("CriOS/140.0.0.0 Mobile/15E148 Safari/604.1"), false],
    [
      "Safari on a Mac",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.3 Safari/605.1.15",
      false,
    ],
  ])("%s: %s", (_, userAgent, expected) => {
    expect(drawsBehindStatusBar({ userAgent, standalone: false })).toBe(expected);
  });

  it("is not so of an app on the home screen, which starts at the top of the screen", () => {
    expect(
      drawsBehindStatusBar({ userAgent: iPhone("Version/27.3 Mobile/15E148 Safari/604.1"), standalone: true }),
    ).toBe(false);
  });
});
