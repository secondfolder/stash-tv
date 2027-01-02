import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  APP_PATH,
  PLUGIN_NAMESPACE,
  SHORT_APP_PATH,
  STASH_QUEUE_PARAMS,
  STASH_QUEUE_SCENE_PARAM,
  TV_CONFIG_STORAGE_KEY,
} from "../tv-ui/src/base/constants";
import type { ConfigDataFragment, ConfigInterfaceResult } from "stash-ui/dist/src/core/generated-graphql.js";
import type { CheckboxGroup } from "stash-ui/dist/src/components/Settings/SettingsInterfacePanel/CheckboxGroup";
import type { ListFilterModel } from "stash-ui/dist/src/models/list-filter/filter";
import StashTvLogo from "../tv-ui/src/assets/stash-tv-logo.svg?react";

const { PluginApi } = window;
const { React } = PluginApi;

const graphqlClient = PluginApi.utils.StashService.getClient();

/**
 * Sends the browser on from `/tv`, where Stash serves its own UI as it does for any path it doesn't know, to the app,
 * with the params it was opened with. Stash's UI is hidden meanwhile, or its "page not found" would flash up.
 *
 * @see docs/plugin.md § "The short address"
 */
function redirectFromShortAddress() {
  const { pathname, search, hash } = window.location;
  if (pathname !== SHORT_APP_PATH && pathname !== SHORT_APP_PATH + "/") return;
  const { style } = document.documentElement;
  style.visibility = "hidden";
  style.backgroundColor = "black";
  window.location.replace(APP_PATH + search + hash);
}
redirectFromShortAddress();

/**
 * Stash runs every plugin's script again in the page it's already running in, e.g. when the page re-fetches its plugins
 * after a scan finishes (it resets its Apollo store, stashapp/stash#7346). A patch registered again is applied on top of the first, so each
 * of our components was rendered twice, and any hook adding to Stash's page (see `useContainerIn`) was then run twice
 * too. So patches are only registered the first time the script runs in a page.
 */
const SCRIPT_RUN_FLAG = "__stashTvPluginScriptRun";
const isFirstScriptRun = !(window as unknown as Record<string, unknown>)[SCRIPT_RUN_FLAG];
(window as unknown as Record<string, unknown>)[SCRIPT_RUN_FLAG] = true;
const patch = isFirstScriptRun ? PluginApi.patch : { instead: () => {}, before: () => {} };

/**
 * The next in an "instead" patch's chain (`Original`) from the arguments after its props. It's always the last of them,
 * but not always the second: another plugin's "before" patch can change how many arguments there are, and taking it by
 * position got `undefined` with AI Overhaul's, which blanked all of Stash's UI (see `InsteadArgs`).
 */
function originalFrom<T>(args: [...unknown[], T]): T {
  return args[args.length - 1] as T;
}

// Run setup if first time the plugin is loaded
updateTvConfig(async (tvConfig) => {
  if (tvConfig?.initialSetupComplete) return null;
  await setupPlugin();
  return {
    ...tvConfig,
    initialSetupComplete: true,
  };
}).catch((error) => console.error("Stash TV couldn't finish setting itself up, so will try again next time", error));

// Show Stash TV in the menu bar if it's been enabled in the plugin config
patch.instead("PluginSettings", function (props, ...args) {
  const Original = originalFrom(args);
  const [settingResetComplete, setSettingResetComplete] = React.useState(false);
  const [settingResetError, setSettingResetError] = React.useState<string | null>(null);
  const [stashTvConfig, setStashTvConfig] = PluginApi.React.useState<StashTvConfig | null>(null);

  const isStashTv = props.pluginID === PLUGIN_NAMESPACE;

  const resetStashTvSettings = async () => {
    setSettingResetComplete(false);
    setSettingResetError(null);
    try {
      await updateTvConfig(() => ({}));
    } catch (error) {
      setSettingResetError(error instanceof Error ? error.message : String(error));
      return;
    }
    setStashTvConfig(null);
    setSettingResetComplete(true);
  };

  PluginApi.React.useEffect(() => {
    if (!isStashTv) return;
    getStashConfig().then((config) => setStashTvConfig(config.plugins[PLUGIN_NAMESPACE]));
  }, [isStashTv]);

  const isDevOptionsEnabled = PluginApi.React.useMemo(() => {
    const savedState =
      stashTvConfig && TV_CONFIG_STORAGE_KEY in stashTvConfig ? stashTvConfig[TV_CONFIG_STORAGE_KEY] : undefined;
    if (typeof savedState !== "string") return false;
    try {
      return JSON.parse(savedState)?.state?.showDevOptions;
    } catch {
      // Settings that can't be read are what someone may be here to reset, so they mustn't take the page with them
      return false;
    }
  }, [stashTvConfig]);

  if (!isStashTv) return <Original {...props} />;

  // A single element rather than an array, as with the ScenePage patch below
  return (
    <>
      <Original {...props} />
      <div className="plugin-settings">
        <div className="setting"></div> {/* Dummy setting to force line between settings */}
        <div className="setting">
          <div>
            <h3>Reset all Stash TV settings</h3>
            <div className="sub-heading">
              Stash TV has its own settings which are configurable from the settings panel in the Stash TV interface.
              This resets those settings to default.
            </div>
            {settingResetError && (
              <div className="sub-heading text-danger" role="alert">
                Couldn't reset the settings: {settingResetError}
              </div>
            )}
          </div>
          <div>
            <PluginApi.libraries.Bootstrap.Button onClick={resetStashTvSettings} variant="warning">
              {settingResetComplete && (
                <>
                  <FontAwesomeIcon icon={PluginApi.libraries.FontAwesomeSolid.faCheck} />{" "}
                </>
              )}
              Reset
            </PluginApi.libraries.Bootstrap.Button>
          </div>
        </div>
        {isDevOptionsEnabled && (
          <div className="setting">
            <div>
              <details>
                <summary>
                  <h3 style={{ display: "inline" }}>Stash TV settings JSON</h3>
                </summary>
                <pre>
                  {JSON.stringify(
                    stashTvConfig &&
                      TV_CONFIG_STORAGE_KEY in stashTvConfig &&
                      typeof stashTvConfig[TV_CONFIG_STORAGE_KEY] === "string"
                      ? { ...stashTvConfig, [TV_CONFIG_STORAGE_KEY]: "<app state data>" }
                      : stashTvConfig,
                    null,
                    2,
                  )}
                </pre>
                {stashTvConfig &&
                  TV_CONFIG_STORAGE_KEY in stashTvConfig &&
                  typeof stashTvConfig[TV_CONFIG_STORAGE_KEY] === "string" && (
                    <>
                      App state stored in Stash TV config:
                      <pre>{JSON.stringify(JSON.parse(stashTvConfig[TV_CONFIG_STORAGE_KEY]), null, 2)}</pre>
                    </>
                  )}
              </details>
            </div>
            <div></div> {/* To stop :last-child style right-aligning this */}
          </div>
        )}
      </div>
    </>
  );
});

// Show Stash TV in the menu bar if it's been enabled in the plugin config
patch.instead("MainNavBar.MenuItems", function ({ children, ...props }, ...args) {
  const Original = originalFrom(args);
  const { data: stashConfig, loading: stashConfigLoading } = PluginApi.GQL.useConfigurationQuery();
  const showNavButton = stashConfig?.configuration?.interface?.menuItems?.includes("tv");

  // Add the button to the navbar
  return (
    <Original {...props}>
      {children}
      {!stashConfigLoading && showNavButton && <StashTVButtonInner />}
    </Original>
  );
});

type CheckboxGroupProps = React.ComponentProps<typeof CheckboxGroup>;

// Include Stash TV in the settings under the list of possible menu bar items to show
patch.before("CheckboxGroup", function (...args: [CheckboxGroupProps]) {
  const [props, ...otherArgs] = args;
  if (props.groupId !== "menu-items") return [props, ...otherArgs];

  return [
    {
      ...props,
      items: [...props.items, { id: "tv", headingID: "TV" }],
    },
    ...otherArgs,
  ];
});

const StashTVButtonInner = () => {
  return (
    <div data-rb-event-key={APP_PATH} className="col-4 col-sm-3 col-md-2 col-lg-auto nav-link" id="StashTVButton">
      <a
        href={APP_PATH}
        className="minimal p-4 p-xl-2 d-flex d-xl-inline-block flex-column justify-content-between align-items-center btn btn-primary"
        target="_blank"
      >
        {/* svg-inline--fa sizes and aligns it like the other nav icons, which are FontAwesome's */}
        <StashTvLogo className="svg-inline--fa fa-icon nav-menu-icon d-block d-xl-inline mb-2 mb-xl-0" />
        <span>TV</span>
      </a>
    </div>
  );
};

// Add a button opening the scene page's queue in Stash TV to the queue's controls. The queue viewer isn't patchable
// itself, so the button is put in its controls once they're rendered.
patch.instead("ScenePage", function (props, ...args) {
  const Original = originalFrom(args);
  // A single element rather than an array: Stash passes the result on to "after" patches with `args.concat(result)`,
  // which spreads an array, so another plugin's after patch reading its last argument would get only the button.
  return (
    <>
      <Original {...props} />
      <QueueTvButton />
    </>
  );
});

/**
 * Stash TV's link showing the queue described by the scene page URL's search params, starting at the scene the page is
 * playing (see `getStashQueue`)
 */
export function getQueueTvLink({ pathname, search }: Pick<Location, "pathname" | "search">) {
  const sceneParams = new URLSearchParams(search);
  const queueParams = new URLSearchParams();
  for (const [key, value] of sceneParams) {
    if (STASH_QUEUE_PARAMS.includes(key)) queueParams.append(key, value);
  }
  const sceneId = pathname.match(/\/scenes\/(\d+)/)?.[1];
  if (sceneId) queueParams.set(STASH_QUEUE_SCENE_PARAM, sceneId);
  return APP_PATH + "?" + queueParams;
}

const QueueTvButton = () => {
  // Our button goes first in the queue's controls on the right (Stash only adds its own buttons after or between each
  // other's, so it stays first)
  const container = useContainerIn(
    "#queue-viewer .queue-controls > div:last-child",
    "first",
    "span",
    "stash-tv-queue-button",
  );

  if (!container) return null;
  return PluginApi.ReactDOM.createPortal(
    <PluginApi.libraries.Bootstrap.Button
      className="minimal"
      variant="secondary"
      title="Open queue in Stash TV"
      onClick={() => window.open(getQueueTvLink(window.location), "_blank")}
    >
      <StashTvLogo className="svg-inline--fa fa-icon" />
    </PluginApi.libraries.Bootstrap.Button>,
    container,
  );
};

type SceneListProps = { filter: ListFilterModel; selectedIds: Set<string> };

// Add an item opening the scene list in Stash TV to the list's operations menu (the "…" button). The menu isn't
// patchable itself, so the scene list is patched to put the item in the menu once it's rendered.
patch.instead("SceneList", function (props, ...args) {
  const Original = originalFrom(args);
  // A single element rather than an array, as with the ScenePage patch above
  return (
    <>
      <Original {...props} />
      <SceneListTvMenuItem filter={props.filter} selectedIds={props.selectedIds} />
    </>
  );
});

/**
 * Stash TV's link showing a scene list as a queue, as Stash's own "Play" does: the scenes selected if there are any,
 * otherwise everything the list's filter matches, from the top. It's in the format Stash's scene page has its queue in
 * (`SceneQueue.makeLink`), which isn't in the PluginApi, so is built here.
 */
export function getSceneListTvLink(filter: Pick<ListFilterModel, "getEncodedParams">, selectedIds: Set<string>) {
  const params: string[] = [];
  if (selectedIds.size > 0) {
    for (const id of selectedIds) params.push(`qs=${id}`);
  } else {
    // Already URL-encoded
    const { sortby, sortdir, q, c } = filter.getEncodedParams();
    if (sortby) params.push(`qsort=${sortby}`);
    if (sortdir) params.push(`qsortd=${sortdir}`);
    if (q) params.push(`qfq=${q}`);
    for (const criterion of c ?? []) params.push(`qfc=${criterion}`);
    // Stash recognises a filter queue by its page
    params.push("qfp=1");
  }
  return APP_PATH + "?" + params.join("&");
}

const SceneListTvMenuItem = ({ filter, selectedIds }: SceneListProps) => {
  // Our item goes last in the menu, after Stash's own. The menu is put in the page's body, and is only rendered once
  // it's first opened.
  const container = useContainerIn(
    ".dropdown-menu.scene-list-operations-dropdown",
    "last",
    "div",
    "stash-tv-menu-item",
  );

  if (!container) return null;
  return PluginApi.ReactDOM.createPortal(
    <a
      className="dropdown-item bg-secondary text-white"
      href={getSceneListTvLink(filter, selectedIds)}
      target="_blank"
      // The item isn't one of the menu's own, so it doesn't close it: close it by its toggle as Stash's items do
      onClick={() => {
        const toggleId = container.parentElement?.getAttribute("aria-labelledby");
        if (toggleId) document.getElementById(toggleId)?.click();
      }}
    >
      Open in Stash TV
    </a>,
    container,
  );
};

/**
 * A container of our own kept in the element `selector` finds, first or last in it, to render into with a portal: for
 * adding to parts of Stash's UI that aren't patchable. That element can be rendered after our component is, and be
 * re-rendered, so the page is watched for it.
 */
function useContainerIn(selector: string, position: "first" | "last", tagName: string, className: string) {
  const [container, setContainer] = React.useState<HTMLElement | null>(null);

  React.useEffect(() => {
    const ourContainer = document.createElement(tagName);
    ourContainer.className = className;
    const placeContainer = () => {
      const parent = document.querySelector(selector);
      if (!parent) return;
      // Another copy of this component's container (see `isFirstScriptRun`) is already there: leave it, as moving ours
      // in front of it would have it move itself back in front of ours, and so on, forever
      if (Array.from(parent.children).some((child) => child !== ourContainer && child.classList.contains(className)))
        return;
      if (position === "first" && parent.firstChild !== ourContainer) parent.prepend(ourContainer);
      if (position === "last" && parent.lastChild !== ourContainer) parent.append(ourContainer);
    };
    placeContainer();
    setContainer(ourContainer);
    const observer = new MutationObserver(placeContainer);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      ourContainer.remove();
    };
  }, [selector, position, tagName, className]);

  return container;
}

/** The plugin's config in Stash: this, and what the app keeps in it (see docs/state-and-config.md § "Hybrid Storage") */
type StashTvConfig = {
  initialSetupComplete?: boolean;
};

type Config = ConfigDataFragment & { plugins: { [PLUGIN_NAMESPACE]: StashTvConfig } };

async function updateTvConfig(
  configUpdate:
    | Partial<StashTvConfig>
    | ((tvConfig: StashTvConfig, allStashConfig: Config) => StashTvConfig | null | Promise<StashTvConfig | null>),
) {
  return getStashConfig()
    .then(async (config) =>
      typeof configUpdate === "function"
        ? await configUpdate(config.plugins[PLUGIN_NAMESPACE], config)
        : { ...config.plugins[PLUGIN_NAMESPACE], ...configUpdate },
    )
    .then((newConfig) => {
      if (!newConfig) return;
      return graphqlClient.mutate({
        mutation: PluginApi.GQL.ConfigurePluginDocument,
        variables: {
          plugin_id: PLUGIN_NAMESPACE,
          input: newConfig,
        },
        update: evictConfiguration,
      });
    });
}

async function updateInterfaceConfig(
  configUpdate: Partial<ConfigInterfaceResult> | ((interfaceConfig: ConfigInterfaceResult) => ConfigInterfaceResult),
) {
  return getStashConfig()
    .then((allStashConfig) =>
      typeof configUpdate === "function"
        ? configUpdate(allStashConfig.interface)
        : { ...allStashConfig.interface, ...configUpdate },
    )
    .then((newInterfaceConfig) => {
      return graphqlClient.mutate({
        mutation: PluginApi.GQL.ConfigureInterfaceDocument,
        variables: {
          input: newInterfaceConfig,
        },
        update: evictConfiguration,
      });
    });
}

/**
 * Drops Stash's cached configuration after changing it, so whatever shows it (e.g. the nav bar, through its
 * Configuration query) fetches it again, as Stash's own settings do. Without it, the TV link the first run adds to the
 * nav bar only appeared once the page was reloaded.
 */
function evictConfiguration(cache: Parameters<typeof PluginApi.utils.StashService.evictQueries>[0]) {
  PluginApi.utils.StashService.evictQueries(cache, [PluginApi.GQL.ConfigurationDocument]);
}

async function getStashConfig() {
  const result = await graphqlClient.query({
    query: PluginApi.GQL.ConfigurationDocument,
  });
  return result.data?.configuration as Config;
}

export async function setupPlugin() {
  // Add Stash TV to nav bar menu items
  await updateInterfaceConfig((interfaceConfig) => ({
    ...interfaceConfig,
    menuItems: Array.from(new Set([...(interfaceConfig.menuItems || []), "tv"])),
  }));
}
