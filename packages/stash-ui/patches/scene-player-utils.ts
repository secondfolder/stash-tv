import videojs, { VideoJsPlayer } from "video.js";

// This is used by Stash components which only expect there to ever be one player at a time so we have to
// do some messy stuff to update this such that it is always pointing at the currently focused player
export let VIDEO_PLAYER_ID = "";

export const getPlayer = () => videojs.getPlayer(VIDEO_PLAYER_ID);

export const getPlayerPosition = () => getPlayer()?.currentTime();

export type AbLoopOptions = {
  start: number;
  end: number | false;
  enabled?: boolean;
};

export type AbLoopPluginApi = {
  getOptions: () => AbLoopOptions;
  setOptions: (options: AbLoopOptions) => void;
};

export const getAbLoopPlugin = () => {
  const player = getPlayer();
  if (!player) return null;
  const { abLoopPlugin } = player as VideoJsPlayer & {
    abLoopPlugin?: AbLoopPluginApi;
  };
  return abLoopPlugin ?? null;
};

// This module can be evaluated more than once in a page (on a hot reload in development, and on every boot in Stash
// TV's integration tests), so stop the previous copy's watchers first. They would otherwise run for as long as the
// page does, each keeping its copy, and the elements it last saw, in memory.
const stopWatchingKey = Symbol.for("stash-ui.scene-player-utils.stop-watching");
const pageWindow: Window & { [stopWatchingKey]?: () => void } = window;
pageWindow[stopWatchingKey]?.();
pageWindow[stopWatchingKey] = watchForCurrentVideoClass(element => {
  VIDEO_PLAYER_ID = element.querySelector('video-js')?.id || "";
})

function watchForCurrentVideoClass(callback: (element: Element) => void): () => void {
  const observers: MutationObserver[] = [];

  function observeVideoScroller(videoScroller: Element): void {
    function handleCurrentVideoElement(target: Element): void {
      if (target.querySelector('video-js')) {
        callback(target);
      } else {
        // Wait for video-js element to be added
        const videoJsObserver = new MutationObserver((mutations: MutationRecord[]) => {
          if (target.querySelector('video-js')) {
            callback(target);
            videoJsObserver.disconnect();
          }
        });

        videoJsObserver.observe(target, {
          childList: true,
          subtree: true
        });

        observers.push(videoJsObserver);
      }
    }

    const observer = new MutationObserver((mutations: MutationRecord[]) => {
      mutations.forEach((mutation) => {
        if (mutation.type === 'attributes' && mutation.attributeName === 'class') {
          const target = mutation.target as Element;
          // Check if target is a direct child of videoScroller
          if (target.parentElement === videoScroller && target.classList.contains('current-video')) {
            handleCurrentVideoElement(target);
          }
        }
      });
    });

    observer.observe(videoScroller, {
      attributes: true,
      attributeFilter: ['class'],
      subtree: true // Need subtree to observe children
    });

    // A slide can also be added already current (its data arriving after a jump, replacing a placeholder), with no
    // class change to notice
    const addedObserver = new MutationObserver((mutations: MutationRecord[]) => {
      mutations.forEach((mutation) => {
        mutation.addedNodes.forEach((node) => {
          if (node instanceof Element && node.classList.contains('current-video')) {
            handleCurrentVideoElement(node);
          }
        });
      });
    });
    addedObserver.observe(videoScroller, { childList: true });
    observers.push(addedObserver);

    for (const child of videoScroller.children) {
      if (child.classList.contains('current-video')) {
        handleCurrentVideoElement(child);
      }
    }

    observers.push(observer);
  }

  // Observe all existing VideoScroller elements
  document.querySelectorAll('.VideoScroller').forEach(observeVideoScroller);

  // Optionally watch for new VideoScroller elements being added
  const rootObserver = new MutationObserver((mutations: MutationRecord[]) => {
    mutations.forEach((mutation) => {
      mutation.addedNodes.forEach((node) => {
        if (node.nodeType === Node.ELEMENT_NODE) {
          const element = node as Element;
          if (element.classList?.contains('VideoScroller')) {
            observeVideoScroller(element);
          }
          // Check descendants too
          element.querySelectorAll?.('.VideoScroller').forEach(observeVideoScroller);
        }
      });
    });
  });

  rootObserver.observe(document.body, {
    childList: true,
    subtree: true
  });

  observers.push(rootObserver);

  // Return disconnect function
  return () => observers.forEach(obs => obs.disconnect());
}
