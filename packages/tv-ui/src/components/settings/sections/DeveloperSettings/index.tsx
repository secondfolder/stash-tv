import React, { useEffect, useMemo, useState } from "react";
import { Button, Form } from "react-bootstrap";
import { LogLevel } from "@logtape/logtape";
import { DebuggingInfo, useTvConfig, type HoldMenuType } from "../../../../store/tvConfig";
import { getLoggers } from "../../../../helpers/logging";
import { getFunctionFromString } from "../../../../helpers/getFunctionFromString";
import { resetStashTvConfig } from "../../../../helpers/stash-config-storage";
import Select from "../../Select";
import Switch from "../../Switch";
import { videoJsEvents } from "./video-js-events";
import { useShallow } from "zustand/react/shallow";

/** The pretend gamepads that can be connected (see `useFakeGamepad`) */
const fakeGamepadOptions = [
  { value: null, label: "None" },
  { value: "xbox", label: "Xbox" },
  { value: "playstation", label: "PlayStation" },
] as const;

const logLevelOptions = Object.entries(
  {
    "trace": "Trace (most verbose)",
    "debug": "Debug",
    "info": "Info",
    "warning": "Warning",
    "error": "Error",
    "fatal": "Fatal (least verbose)",
  } satisfies { [K in LogLevel]: string; }
).map(([value, label]) => ({
  value: value as LogLevel,
  label,
}));

const showDebuggingInfoOptions = Object.entries(
  {
    "render-debugging": "Render Debugging",
    "onscreen-info": "On-screen Info",
    "virtualizer-debugging": "Virtualizer Debugging",
  } satisfies { [K in DebuggingInfo]: string; }
).map(([value, label]) => ({
  value: value as DebuggingInfo,
  label,
}));

const holdMenuOptions = Object.entries(
  {
    "list": "List",
    "pie": "Pie",
  } satisfies { [K in HoldMenuType]: string; }
).map(([value, label]) => ({
  value: value as HoldMenuType,
  label,
}));

type LoggerOption = { value: readonly string[]; label: string };

/** Whether two logger categories are the same */
function sameCategory(a: readonly string[], b: readonly string[]) {
  return a.length === b.length && a.every((part, index) => part === b[index]);
}

/**
 * The settings panel's Developer Options section: logging, debugging info, feed loading tweaks and a fake gamepad.
 * Only shown once turned on (by tapping the panel's title five times).
 */
export function DeveloperSettings() {
  const {
    videoJsEventsToLog,
    logLevel,
    loggersToShow,
    loggersToHide,
    showDebuggingInfo,
    pageSize,
    maxMedia,
    renderedMediaItemsBuffer,
    mediaItemsModifierFunction,
    fakeGamepad,
    holdMenu,
    set: setTvConfig,
    getDefault: getDefaultAppSetting,
  } = useTvConfig(useShallow(state => ({
    videoJsEventsToLog: state.videoJsEventsToLog,
    logLevel: state.logLevel,
    loggersToShow: state.loggersToShow,
    loggersToHide: state.loggersToHide,
    showDebuggingInfo: state.showDebuggingInfo,
    pageSize: state.pageSize,
    maxMedia: state.maxMedia,
    renderedMediaItemsBuffer: state.renderedMediaItemsBuffer,
    mediaItemsModifierFunction: state.mediaItemsModifierFunction,
    fakeGamepad: state.fakeGamepad,
    holdMenu: state.holdMenu,
    set: state.set,
    getDefault: state.getDefault,
  })));

  // Loggers are created as they're first used, so keep checking for new ones
  const [loggers, setLoggers] = useState(getLoggers());
  const [resetting, setResetting] = useState(false);
  useEffect(() => {
    const interval = setInterval(() => {
      const newLoggers = getLoggers().filter(newLogger => !loggers.includes(newLogger))
      if (newLoggers.length === 0) return;
      setLoggers([
        ...loggers,
        ...newLoggers
      ]);
    }, 1000);
    return () => clearInterval(interval);
  }, [loggers]);

  const loggerOptions = useMemo(() => loggers
    .map(logger => logger.category)
    .filter(category =>
      category.length // Exclude root logger
      && category[0] !== "logtape" // Exclude logtape internal loggers
      && (category.length !== 1 || category[0] !== "stash-tv") // Exclude root stash-tv logger
    )
    .map((category): LoggerOption => ({
      value: category,
      label: category.join(" / ").replace(/^stash-tv \/ /, ""),
    }))
    .toSorted((a, b) => a.label.localeCompare(b.label))
  , [loggers]);

  const hydratedMediaItemsModifierFunction = mediaItemsModifierFunction && getFunctionFromString(mediaItemsModifierFunction)
  const mediaItemsModifierFunctionValidity = useMemo(() => {
    if (!hydratedMediaItemsModifierFunction) return ""
    if (hydratedMediaItemsModifierFunction instanceof Error) {
      return hydratedMediaItemsModifierFunction.message
    }
    try {
      if (!Array.isArray(hydratedMediaItemsModifierFunction([]))) {
        return "Does not return an array"
      }
    } catch(error) {
      return `Threw an error when run: ${error}`
    }
    return ""
  }, [hydratedMediaItemsModifierFunction])

  return <>
    <Form.Group>
      <Switch
        id="show-dev-options"
        label="Hide Developer Options"
        checked={true}
        onChange={() => setTvConfig("showDevOptions", false)}
      />
      <Form.Text className="text-muted">Hide developer options.</Form.Text>
    </Form.Group>

    <Form.Group>
      <label htmlFor="hold-menu">
        Menu When Holding the Video
      </label>
      <Select<{ value: HoldMenuType; label: string }>
        inputId="hold-menu"
        value={holdMenuOptions.find(option => option.value === holdMenu) ?? null}
        onChange={(newValue: { value: HoldMenuType; label: string } | null) => newValue && setTvConfig("holdMenu", newValue.value)}
        options={holdMenuOptions}
      />
      <Form.Text className="text-muted">
        What tapping and holding a video opens, to choose how fast to play it or how far to jump: a list to slide along
        then left or right, or a pie with every option on both sides. A gamepad stick
        for playback rates works the pie too, or with the list just plays faster the higher up it points.
      </Form.Text>
    </Form.Group>

    <Form.Group>
      <label htmlFor="log-level">
        Log Level to Show
      </label>
      <Select<{ value: LogLevel; label: string }>
        inputId="log-level"
        value={logLevelOptions.find(option => option.value === logLevel) ?? null}
        onChange={(newValue: { value: LogLevel; label: string } | null) => newValue?.value && setTvConfig("logLevel", newValue.value)}
        options={logLevelOptions}
      />
      <Form.Text className="text-muted">The level of logging detail.</Form.Text>
    </Form.Group>

    <Form.Group>
      <label htmlFor="loggers-to-show">
        Loggers to Show
      </label>
      <Select<LoggerOption, true>
        inputId="loggers-to-show"
        expandWidthToFit={true}
        options={loggerOptions}
        value={loggerOptions.filter(({value: category}) => loggersToShow.some(shown => sameCategory(category, shown)))}
        onChange={(newValues: readonly LoggerOption[]) => setTvConfig("loggersToShow", newValues.map((option) => option.value))}
        isMulti={true}
        closeMenuOnSelect={false}
      />
      <Form.Text className="text-muted">Loggers to show logs from. An empty list will show any that aren't otherwise hidden.</Form.Text>
    </Form.Group>

    <Form.Group>
      <label htmlFor="loggers-to-hide">
        Loggers to Hide
      </label>
      <Select<LoggerOption, true>
        inputId="loggers-to-hide"
        expandWidthToFit={true}
        options={loggerOptions}
        value={loggerOptions.filter(({value: category}) => loggersToHide.some(hidden => sameCategory(category, hidden)))}
        placeholder="All loggers"
        onChange={(newValues: readonly LoggerOption[]) => setTvConfig("loggersToHide", newValues.map((option) => option.value))}
        isMulti={true}
        closeMenuOnSelect={false}
      />
      <Form.Text className="text-muted">Loggers to hide logs from.</Form.Text>
    </Form.Group>

    <Form.Group>
      <label htmlFor="video-js-events-to-log">
        Video.js Events To Log
      </label>
      <Select<{ label: string; value: string }, true>
        inputId="video-js-events-to-log"
        value={videoJsEventsToLog.map(eventName => ({
          label: eventName,
          value: eventName,
        }))}
        onChange={(newValue: readonly { label: string; value: string }[]) => setTvConfig(
          "videoJsEventsToLog",
          newValue.some((item) => item.value === "all") ? videoJsEvents : newValue.map((item) => item.value)
        )}
        options={["all", ...videoJsEvents].map(eventName => ({
          label: eventName,
          value: eventName,
        }))}
        placeholder="Select video.js events to log"
        isMulti={true}
        closeMenuOnSelect={false}
      />
      <Form.Text className="text-muted">
        Which video.js events to log to the console.
      </Form.Text>
    </Form.Group>

    <Form.Group>
      <label htmlFor="show-debugging-info">
        Additional Debugging Info
      </label>
      <Select<{ value: DebuggingInfo; label: string }, true>
        inputId="show-debugging-info"
        value={showDebuggingInfoOptions.filter(option => showDebuggingInfo.includes(option.value))}
        onChange={(newValues: readonly { value: DebuggingInfo; label: string }[]) => setTvConfig("showDebuggingInfo", newValues.map((option) => option.value))}
        options={showDebuggingInfoOptions}
        isMulti={true}
        closeMenuOnSelect={false}
      />
      <Form.Text className="text-muted">Additional debugging information.</Form.Text>
    </Form.Group>

    <Form.Group>
      <label htmlFor="page-size">
        Media Loading Page Size
      </label>
      <Form.Control
        type="number"
        id="page-size"
        className="text-input"
        value={pageSize}
        onChange={(event: React.ChangeEvent<HTMLInputElement>) => {
          const newSize = Number.parseInt(event.currentTarget.value)
          if (isNaN(newSize) || newSize < 1) return;
          setTvConfig("pageSize", newSize)
        }}
      />
      <Form.Text className="text-muted">
        (Reload page to take effect.)
        Load this many media at a time. Default is {getDefaultAppSetting("pageSize")}. Changing this can impact performance.
      </Form.Text>
    </Form.Group>

    <Form.Group>
      <label htmlFor="max-media">
        Limit Number of Media in Media Filter
      </label>
      <Form.Control
        type="number"
        id="max-media"
        className="text-input"
        value={maxMedia ?? ""}
        onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
          setTvConfig(
            "maxMedia",
            event.currentTarget.value
              ? Number.parseInt(event.currentTarget.value)
              : undefined
          )
        }
      />
      <Form.Text className="text-muted">
        Normally the feed can be scrolled till all media in the media filter have been displayed. But with this
        set only this many media will be displayed.
      </Form.Text>
    </Form.Group>

    <Form.Group>
      <label htmlFor="rendered-media-items-buffer">
        Upcoming media to render at a time
      </label>
      <Form.Control
        type="number"
        id="rendered-media-items-buffer"
        className="text-input"
        value={renderedMediaItemsBuffer}
        onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
          setTvConfig(
            "renderedMediaItemsBuffer",
            event.currentTarget.value
              ? Number.parseInt(event.currentTarget.value)
              : 0
          )
        }
      />
      <Form.Text className="text-muted">
        The maximum number of media upcoming media to be rendered off screen. Default is {getDefaultAppSetting("renderedMediaItemsBuffer")}. Changing this can impact performance.
      </Form.Text>
    </Form.Group>

    <Form.Group>
      <label htmlFor="media-items-modifier-function">
        Media Items Modifier Function
      </label>
      <Form.Control
        as="textarea"
        id="media-items-modifier-function"
        className="text-input"
        value={mediaItemsModifierFunction}
        onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
          setTvConfig(
            "mediaItemsModifierFunction",
            event.currentTarget.value
          )
        }
        placeholder={"(mediaItems) => {\n  return mediaItems.toReversed()\n}"}
      />
      {mediaItemsModifierFunctionValidity && <div>
        {mediaItemsModifierFunctionValidity}
      </div>}
      <Form.Text className="text-muted">
        A JavaScript function that can be used to modified the content and ordering of the displayed media items.
        The function is given the media items array as an argument and it must return an array of media items.
      </Form.Text>
    </Form.Group>

    <Form.Group>
      <Button
        onClick={() => window.location.reload()}
      >
        Reload Page
      </Button>
    </Form.Group>

    <Form.Group>
      <Button
        variant="warning"
        disabled={resetting}
        onClick={async () => {
          setResetting(true)
          await resetStashTvConfig()
          // Starting again with the defaults, rather than the settings still loaded
          window.location.reload()
        }}
      >
        Reset All Settings
      </Button>
      <Form.Text className="text-muted">
        Reset every setting kept in Stash to its default (as "Reset all Stash TV settings" in Stash's plugin settings
        does), then reload. Settings kept only on this device are left as they are.
      </Form.Text>
    </Form.Group>

    <Form.Group>
      <label htmlFor="fake-gamepad">Fake gamepad</label>
      <Select<typeof fakeGamepadOptions[number]>
        inputId="fake-gamepad"
        value={fakeGamepadOptions.find(option => option.value === fakeGamepad) ?? null}
        onChange={(newValue: typeof fakeGamepadOptions[number] | null) => newValue && setTvConfig("fakeGamepad", newValue.value)}
        options={fakeGamepadOptions}
      />
      <Form.Text className="text-muted">
        Connect a pretend gamepad, to try the gamepad settings without one. Only on this device. Its controls can
        be pressed from the browser's console with <code>fakeGamepad.press("south")</code>,{" "}
        <code>fakeGamepad.hold("dpad-right", true)</code> and{" "}
        <code>fakeGamepad.push("left-stick-right", 0.8)</code>.
      </Form.Text>
    </Form.Group>
  </>
}
