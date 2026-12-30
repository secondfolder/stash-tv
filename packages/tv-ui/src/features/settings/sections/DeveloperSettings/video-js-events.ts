/**
 * Every event a Video.js player sends, for choosing which to log.
 *
 * Taken from: https://gist.github.com/alexrqs/a6db03bade4dc405a61c63294a64f97a?permalink_comment_id=4312389#gistcomment-4312389
 */
export const videoJsEvents = [
  ...new Set([
    // HTMLMediaElement events
    "abort",
    "canplay",
    "canplaythrough",
    "durationchange",
    "emptied",
    "ended",
    "error",
    "loadeddata",
    "loadedmetadata",
    "loadstart",
    "pause",
    "play",
    "playing",
    "progress",
    "ratechange",
    "seeked",
    "seeking",
    "stalled",
    "suspend",
    "timeupdate",
    "volumechange",
    "waiting",

    // HTMLVideoElement events
    "enterpictureinpicture",
    "leavepictureinpicture",

    // Element events
    "fullscreenchange",
    "resize",

    // video.js events
    "audioonlymodechange",
    "audiopostermodechange",
    "controlsdisabled",
    "controlsenabled",
    "debugon",
    "debugoff",
    "disablepictureinpicturechanged",
    "dispose",
    "enterFullWindow",
    "error",
    "exitFullWindow",
    "firstplay",
    "fullscreenerror",
    "languagechange",
    "loadedmetadata",
    "loadstart",
    "playerreset",
    "playerresize",
    "posterchange",
    "ready",
    "textdata",
    "useractive",
    "userinactive",
    "usingcustomcontrols",
    "usingnativecontrols",
  ]),
];
