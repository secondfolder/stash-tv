# Loading feedback plan

**Date:** 2026-12-31
**Checked against:** `9129bef62` (develop), and the Stash code in `packages/stash-ui/stash`
**Status:** not started. The wording and timings are proposals

## Goal

Tell the user why a video isn't playing and what they can do about it. Libraries and servers vary, so one video plays at once and the next, a WMV on old hardware say, takes a long time to convert. All the user sees at the moment is a spinner, whether Stash is converting, the connection is slow or the video will never play.

**Never state a guess as a fact.** Each message is only as definite as the signals behind it: "is" when we're certain, "probably" or "seems" when the evidence is good, and no cause at all otherwise.

## Signals

### Known before the video starts

These are in the scene the player already has. They give the reason a video needs converting, and how hard that's likely to be. They can't tell whether the server will cope, so none of them triggers a message by itself.

| Signal | What it tells us | How sure |
| --- | --- | --- |
| `sceneStreams` has no "Direct stream" | Stash has ruled out sending the original, because of its container or its audio | Certain |
| `video_codec` | Whether the browser should play the original (`canPlayType()`), and whether an MP4 or WebM stream is re-encoded | Playing: good. Re-encoding: certain |
| `audio_codec` | Whether the audio is why there's no direct stream | Good |
| `width`, `height`, `frame_rate` | How much work converting is. 4K at 60fps has about 8 times the pixels of 1080p at 30fps | Rough |
| `bit_rate`, or `size` ÷ `duration` | The connection speed the original needs | Good, but an average |
| The extension in `path` | The type of file. (Stash has a `format` field, but its scene query doesn't fetch it) | Good |

⚠️ These can be wrong about what will play. An HEVC file labelled `hev1` rather than `hvc1` looks the same here, but Apple's browsers refuse it. The stream that's really playing overrides anything predicted from the file.

### Known from the stream that's playing

| Stream | What Stash does |
| --- | --- |
| Direct stream | Sends a file as it is, so it's never converting |
| MKV | Repackages the video without re-encoding it. Only the audio is converted |
| MP4 | Repackages H.264 that isn't being made smaller. Re-encodes anything else |
| WebM | Repackages VP8 and VP9 that aren't being made smaller. Re-encodes anything else |
| HLS, DASH | Always re-encodes |

### Measured while it loads

| Signal | What it tells us | How sure |
| --- | --- | --- |
| Playback position, and how much is buffered | Whether it's stuck or falling behind | Certain |
| Each chunk's wait and download time (HLS and DASH) | A long wait is the server's, a long download the connection's | Strong after 2–3 chunks |
| Recent connection speed, noted from what's been played | Whether the connection is likely to be the problem. Compared with `bit_rate`, whether it's enough for the original | Good while it's recent |
| A test download, only when there's no recent speed | The same | Good |
| `navigator.onLine` being false | There's probably no network | Likely |

- **Chunk timings** are from the browser's resource timings: `responseStart - requestStart` is the wait and `responseEnd - responseStart` the download. Stash doesn't answer a request for a chunk until it's converted. Tried with a server that did the same, in Chromium and in WebKit (whose own player fetches the chunks):

  | Test | Wait | Download |
  | --- | --- | --- |
  | Slow conversion | about 905ms | about 1ms |
  | Slow connection | about 45ms | about 690ms |

- ⚠️ **Don't use the bandwidth `@videojs/http-streaming` reports.** It counts the wait as part of the download, so a slow conversion looks like a slow connection: about 50 KB/s in the first test, where the connection was as fast as it gets.
- A chunk's timings only appear once it has arrived. So the first wait, and MP4 and WebM streams (one long download each), need the recent connection speed.

#### Recent connection speed

Kept for the whole feed rather than for each video, and noted from downloads that happen anyway:

- **Original streams:** how fast the buffer grows, times the file's bitrate.
- **HLS and DASH chunks:** their size over their download time, leaving out the wait.

⚠️ **A speed noted while a video plays well is only a minimum.** The browser stops downloading once it has buffered enough, so the connection may be much faster. That's enough to rule the connection out. Only an original stream that ran out of buffer shows the connection (or the server's disk) is slow, and how slow.

It counts as recent for 5 minutes, and is forgotten when the browser goes offline or says the network changed, as when a phone leaves Wi-Fi. (Safari doesn't say what kind of network it's on, so there it relies on the time.)

**The test download is the fallback.** It's made only when a video is stuck, the cause matters to the message, and there's no recent speed. So at most once every 5 minutes, and never while videos play well or an original stream is the one that's stuck. It isn't made on a timer, as a speed is only needed when there's a wait to explain. It's the first 500 KB of the original file (`/scene/<id>/stream` with a `Range` header), which Stash never converts, even when it doesn't offer it as a stream.

### When it fails

| Signal | What it tells us | How sure |
| --- | --- | --- |
| The player's error code | Roughly what kind of failure it was | Vague |
| Stash's reply when the failed request is made again | The file is missing (404), a chunk timed out after 15s (500), or HLS and DASH have no cache folder (503) | Usually certain |

⚠️ Don't repeat a request for an MP4, WebM or MKV stream to find out why it failed: each one starts another conversion.

## Messages

### While waiting

| When | Message | Buttons |
| --- | --- | --- |
| Under 3s | None, only the spinner | |
| 3s, cause unknown | Waiting for Stash to send this video… | |
| 3s, re-encoding, and the connection is fast enough | Stash is probably still converting this video | |
| 3s, repackaging, and the connection is fast enough | Stash is probably still preparing this video | |
| 3s, and the connection is slow | Your connection to Stash seems slow | |
| 5s, whatever the cause | The same message | Skip, and Lower quality if it may help |
| 10s, whatever the cause | The same message, and "This is taking a while" | The same |
| Stops repeatedly, and chunks are slow to start | Stash doesn't seem able to convert this video fast enough | Lower quality, Skip |
| Stops repeatedly, and downloads are slow | Your connection seems too slow for this quality | Lower quality, Skip |
| Stops repeatedly, and it's both or unclear | This video is loading too slowly to play smoothly | Lower quality, Skip |

- "Repeatedly" is twice within 30 seconds.
- **The reason goes under a message about converting**, in smaller text, when the file's details give one: "WMV videos usually need converting to play in a browser".
- **Lower quality is offered at 5s only if it may help:** there's a lower quality to pick, and either the connection seems slow or the video is already being re-encoded. ⚠️ Not when Stash is only repackaging it, as a smaller size would have to be re-encoded, which is slower.
- **Skip comes before Lower quality for a heavy original**, such as 4K at 60fps. Decoding the original can be most of the work, so a smaller size may barely help.

### When it fails

Stash's source selector tries the next stream when one won't play, so these wait until it has given up. It doesn't try another after the user picks one.

| When | Message | Buttons |
| --- | --- | --- |
| Stash says the file isn't there | Stash can't find this video's file | Skip |
| Stash says a chunk timed out | Stash took too long to convert this video | Try again, Lower quality, Skip |
| Stash says it has no cache folder | Stash can't convert this video to this format because its cache folder isn't set | Change quality, Skip |
| No reply | Can't reach Stash. (And "You may be offline", if the browser says so) | Try again |
| A stream the user picked won't play | This version of the video wouldn't play | Change quality, Skip |
| Every stream fails, with no clear reason | This video wouldn't play. It may be damaged, or in a format your browser can't play | Try again, Skip |

### Numbers in messages

One small line, shown only when it backs up what the message says:

| Message | Number |
| --- | --- |
| Stash doesn't seem able to convert this video fast enough | Converting at about 0.7× playing speed |
| Your connection seems too slow for this quality | Needs about 20 Mbps, getting about 8 |
| This video is loading too slowly to play smoothly | Loading at about 0.7× playing speed |

- **Below 1× means it'll keep stopping**, so it's never shown for a video loading faster than that.
- "Converting" is only for HLS and DASH, where chunk timings show the server's part. For MP4 and WebM we know only how fast the video loads.
- ⚠️ Stash converts up to 15 chunks (30 seconds) ahead, and those arrive at once. So the converting speed can only be measured from chunks that had to be waited for.

### Rules

- Only for the current video, and not while it's paused, casting or in a background tab.
- A message goes as soon as the video plays on. While waiting, it changes only if the evidence does, and stays for at least 2 seconds so it doesn't flicker.
- No progress bar, percentage or time remaining: Stash doesn't report a conversion's progress.
- No "wait 40 seconds and it'll play smoothly": Stash converts only about 30 seconds ahead, so waiting longer doesn't help a long video.
- No running count of the seconds waited, which makes the wait feel longer without helping.

## Details view

Opened from a message, and also available for a video that plays well.

| Part | What it shows |
| --- | --- |
| Original | File type, codecs, resolution, frame rate and bitrate |
| Playing now | "Original" or "Converted to 1080p (HLS)", and why |
| Loading | Time taken to start, seconds loaded ahead, times it stopped, and the converting and connection speeds. One that isn't known is left out |
| If it failed | Stash's exact error |

It has a Copy button, for bug reports. ⚠️ What's copied leaves out the file's path and name, the video's title and the server's address, including where they're part of Stash's error.

## videojs-errors

Considered [videojs-errors](https://github.com/videojs/videojs-errors) (6.2.0) and decided against installing it. It mostly displays the browser's error codes, which can't tell converting from a slow connection. Its only check for slow loading is a 45-second timeout, and its reload button sets the source itself, bypassing Stash's source selector.

Worth borrowing: judging "stuck" by whether the playback position moves, clearing a message when playback recovers, allowing for background tabs, a button to load the video again, and technical details that can be expanded.

## Steps

1. Check the chunk timings on a real iPhone. Only desktop WebKit has been tried. If they aren't there, use only the speed noted from original streams, and the test download.
2. Write the decision from signals to message as a function that knows nothing of the player, with a test for each row above.
3. Collect the signals from the player, and keep the recent connection speed.
4. Add the messages and their buttons. "Lower quality" must not change the user's saved quality.
5. Add the Details view, and decide where it's opened from when there's no message.
6. Test the whole with a slow conversion, a slow connection, both at once, and each failure.
7. Document it in [video player](../video-player.md).

## Left for later

- Typical start times for the library ("Originals: 0.4s, converted: 9s"), to show whether re-encoding files or changing hardware is worth it. It means storing measurements
- A setting to skip videos that need converting, or that take too long to start
- An icon on videos likely to be slow
- Changing quality automatically, which needs the same signals
