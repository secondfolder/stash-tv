# Loading feedback plan

**Date:** 2026-12-31
**Checked against:** `9129bef62` (develop), and the Stash code in `packages/stash-ui/stash`
**Status:** part 1 done (2027-01-01), part 2 not started. See [video player](../video-player.md) § "Loading feedback" for how it works

**Where part 1 differed from the plan:**

- **Step 1** was checked in the iOS 27 simulator, not on a real iPhone. The timings are there, but not a response's status, so a failed chunk is recognised by its small size.
- **Step 2** was right: such a slide did stay paused. Fixed separately.
- **A failed chunk** is found from the same timings, in every browser, rather than from `retryplaylist`. The video counts as failed only once what's loaded has run out.
- **The failure's cause** comes only from the two safe requests, as the response that failed can't be read from outside the player. So a chunk that timed out is told by how long it took, not by the error's text.
- **"Change quality"** became "Try another version", which picks a stream in another format itself.

## Goal

Tell the user why a video isn't playing and what they can do about it. Libraries and servers vary, so one video plays at once and the next, a WMV on old hardware say, takes a long time to convert. All the user sees at the moment is a spinner, whether Stash is converting, the connection is slow or the video will never play.

**Never state a guess as a fact.** Each message is only as definite as the signals behind it: "is" when we're certain, "probably" or "seems" when the evidence is good, and no cause at all otherwise.

It's built in two parts, as the second depends on measurements that need checking on real servers first:

1. **Messages:** what's shown while waiting and on failure, with their buttons, from the scene's details, the stream, chunk timings and the speed noted from what's played.
2. **Numbers:** the numbers in messages, the Details view and the test download.

## Signals

### Known before the video starts

These are in the scene the player already has. They give the reason a video needs converting, and how hard that's likely to be. They can't tell whether the server will cope, so none of them triggers a message by itself.

| Signal                                | What it tells us                                                                                                        | How sure             |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | -------------------- |
| `sceneStreams` has no "Direct stream" | Stash has ruled out sending the original, because of its container or its audio                                         | Certain              |
| `video_codec`                         | Whether the browser should play the original (`canPlayType()`), and part of whether an MP4 or WebM stream is re-encoded | Good                 |
| `audio_codec`                         | Whether the audio is why there's no direct stream                                                                       | Good                 |
| `width`, `height`, `frame_rate`       | How much work converting is. 4K at 60fps has about 8 times the pixels of 1080p at 30fps                                 | Rough                |
| `bit_rate`, or `size` ÷ `duration`    | The connection speed the original needs                                                                                 | Good, but an average |
| The extension in `path`               | The type of file. (Stash has a `format` field, but its scene query doesn't fetch it)                                    | Good                 |

⚠️ These can be wrong about what will play. An HEVC file labelled `hev1` rather than `hvc1` looks the same here, but Apple's browsers refuse it. The stream that's really playing overrides anything predicted from the file.

### Known from the stream that's playing

| Stream                        | What Stash does                                                                                 |
| ----------------------------- | ----------------------------------------------------------------------------------------------- |
| Direct stream                 | Sends a file as it is, so it's never converting                                                 |
| MKV                           | Repackages the video without re-encoding it, and converts the audio. Only offered for MKV files |
| MP4, with no named size       | Repackages H.264 and re-encodes anything else. Converts the audio                               |
| WebM, with no named size      | Repackages VP8 and VP9 and re-encodes anything else. Converts the audio                         |
| MP4 or WebM with a named size | As above if the video's **longer** side is within the named size, otherwise re-encodes          |
| HLS, DASH                     | Always re-encodes                                                                               |

- ⚠️ **A named size usually means re-encoding, even at the video's own size.** Stash compares the longer side with the size's shorter one (1080 for Full HD), so "MP4 Full HD (1080p)" of a 1920×1080 H.264 file is re-encoded.
- ⚠️ **"Direct stream" isn't always the original.** If Stash has generated a transcode of the scene, it sends that. When the player's video size differs from the file's, note no speed from it and call it "Stash's converted copy".
- **Safari** is only offered the direct stream, HLS and DASH.

### Measured while it loads

| Signal                                                      | What it tells us                                              | How sure                |
| ----------------------------------------------------------- | ------------------------------------------------------------- | ----------------------- |
| Playback position, and how much is buffered                 | Whether it's stuck or falling behind                          | Certain                 |
| Each chunk's wait and download time (HLS and DASH)          | A long wait is the server's, a long download the connection's | Strong after 2–3 chunks |
| Recent connection speed, noted from what's been played      | Whether the connection is likely to be the problem            | Good while it's recent  |
| A test download, only when there's no recent speed (part 2) | The same                                                      | Good                    |
| `navigator.onLine` being false                              | There's probably no network                                   | Likely                  |

#### Chunk timings

From the browser's resource timings: `responseStart - requestStart` is the wait and `responseEnd - responseStart` the download. Stash doesn't answer a request for a chunk until it's converted. Tried with a small server that did the same, in Chromium and in desktop WebKit (whose own player fetches the chunks):

| Test            | Wait        | Download    |
| --------------- | ----------- | ----------- |
| Slow conversion | about 905ms | about 1ms   |
| Slow connection | about 45ms  | about 690ms |

- **A wait counts as converting only above 500ms.** Stash hands chunks out every 200ms, so one that's ready can still take that long.
- **A download is slow if it takes longer than the chunk plays for** (2 seconds). Speeds worked out from small chunks are too low on a connection with a long delay.
- Use a `PerformanceObserver`, as the browser keeps only 250 timings by default.
- ⚠️ Times of 0 mean the browser hid them (the stream is on another origin), not that there was no wait. Treat them as unknown.
- Leave out failed and cached responses, and DASH's audio chunks, which are converted separately.
- A chunk's timings only appear once it has arrived, so they don't explain the first wait. Nor do they help with MP4 and WebM, which are one long download.
- ⚠️ **Don't use the bandwidth `@videojs/http-streaming` reports.** It counts the wait as part of the download, so a slow conversion looks like a slow connection: about 50 KB/s in the first test, where the connection was as fast as it gets.

#### Recent connection speed

Kept for the whole feed rather than for each video, and noted from downloads that happen anyway:

- **Original streams:** how fast the buffer grows, times the file's bitrate.
- **HLS and DASH chunks:** their size over their download time, leaving out the wait.

⚠️ **A speed noted while a video plays well is only a minimum.** The browser stops downloading once it has buffered enough, so the connection may be much faster. That's enough to rule the connection out. Only an original stream that ran out of buffer, or chunks that download slowly, show it's slow. Even then it may be the server's disk.

- It counts as recent for 5 minutes, and is forgotten when the browser goes offline or says the network changed. (Safari doesn't say what kind of network it's on, so there it relies on the time.)
- Don't note a slow speed while another slide is loading, as they share the connection.
- **"Fast enough" for a converted stream:** its chunks' size over the time they play for, once there's been one. Before that, and for MP4 and WebM, at least twice the original's bitrate, as we don't know the converted video's. Otherwise the cause is unknown.
- Multiply what's needed by the playback rate.

#### Test download (part 2)

Made only when a converted video is stuck, the cause matters to the message, and there's no recent speed. So at most once every 5 minutes, and never on a timer, as a speed is only needed when there's a wait to explain.

It's the start of what `scene.paths.stream` sends, which is never converted, with a `Range` header for the first 500 KB and `cache: "no-store"`. It's stopped after 2 seconds, using whatever arrived, so it doesn't hold up the video for long.

### When it fails

**The status and body of the response that failed, noted at the time.** ⚠️ Don't ask for it again to find out: repeating a request for an MP4, WebM or MKV starts another conversion, and for a chunk it can stop and restart the one that's running. Only two requests are safe:

- **One byte of the direct stream**, when the first source fails. A 404 means the file is missing. No other stream says so: MP4 and WebM answer 200 before they've read the file, and HLS and DASH answer 500.
- **The HLS or DASH manifest**, where the browser's own player hid the response from us.

| Response                                      | Meaning                                                   |
| --------------------------------------------- | --------------------------------------------------------- |
| 404 from the direct stream                    | The file is missing                                       |
| 500 with "timed out waiting for segment file" | A chunk wasn't converted within 15s                       |
| Any other 500                                 | The conversion failed                                     |
| 503 mentioning the cache dir                  | HLS and DASH have no cache folder                         |
| Any other 503                                 | Stash isn't converting videos at the moment               |
| 401, 403                                      | Not logged in, or the stream's signed address has expired |
| None                                          | Stash can't be reached                                    |

⚠️ **The player often reports no error:**

- **HLS outside Safari:** `@videojs/http-streaming` retries a failed chunk forever and never raises an error. Listen for `retryplaylist` on the tech. Two failures of the same chunk count as having failed.
- **Network errors (code 2):** Stash's source selector tries the next stream only for codes 3 and 4.

So a video **has failed** when: it gets error 3 or 4 with no stream left to try, or on a stream the user picked; it gets error 2; or the same chunk fails twice.

## Messages

### While waiting

Times are from when the video is current and meant to be playing.

| When                                               | Message                                                                       | Buttons             |
| -------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------- |
| Under 3s                                           | None, only the spinner                                                        |                     |
| 3s, cause unknown                                  | This video is still loading…                                                  |                     |
| 3s, re-encoding, and the connection is fast enough | Stash is probably still converting this video                                 |                     |
| 3s, repackaging, and the connection is fast enough | Stash is probably still preparing this video                                  |                     |
| 3s, and the connection is slow                     | Your connection to Stash seems slow                                           |                     |
| 5s, whatever the cause                             | The same message                                                              | Skip, Lower quality |
| 10s, whatever the cause                            | The same message, and "This is taking a while"                                | The same            |
| Stops repeatedly, and chunks are slow to start     | Stash doesn't seem able to convert this video fast enough                     | Lower quality, Skip |
| Stops repeatedly, and downloads are slow           | This video is arriving too slowly for this quality. It may be your connection | Lower quality, Skip |
| Stops repeatedly, and it's both or unclear         | This video is loading too slowly to play smoothly                             | Lower quality, Skip |
| Isn't moving, with 5s or more buffered             | Your device seems to be struggling to play this video                         | Lower quality, Skip |

- **Repeatedly** is twice within 30 seconds. ⚠️ A stop counts only if the video was playing normally and nothing moved it. Seeks, skims, jumps, loops going round, changes of stream and loading an unloaded slide again don't count. They start the wait again from 0, and the chunk measurements with it, as Stash often has to restart the conversion.
- **The reason goes under a message about converting**, in smaller text, when the file's details give one: "WMV videos usually need converting to play in a browser".

### When it fails

| When                                     | Message                                                                             | Buttons                        |
| ---------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------ |
| The file is missing                      | Stash can't find this video's file                                                  | Skip                           |
| A chunk timed out                        | Stash took too long to convert this video                                           | Try again, Lower quality, Skip |
| The conversion failed                    | Stash couldn't convert this video                                                   | Try again, Skip                |
| No cache folder                          | Stash can't convert this video to this format because its cache folder isn't set    | Change quality, Skip           |
| Stash isn't converting                   | Stash isn't able to convert videos at the moment                                    | Try again, Skip                |
| Not allowed                              | Stash refused to send this video. You may need to log in again                      | Reload the page                |
| Can't be reached                         | Can't reach Stash. (And "You may be offline", if the browser says so)               | Try again                      |
| Network error, but Stash answers         | This video stopped loading                                                          | Try again, Skip                |
| A stream the user picked won't play      | This version of the video wouldn't play                                             | Change quality, Skip           |
| Every stream fails, with no clear reason | This video wouldn't play. It may be damaged, or in a format your browser can't play | Try again, Skip                |
| A preview fails                          | This preview wouldn't play                                                          | Skip                           |

### Buttons

- **Skip** isn't shown on the last item, where there's nothing to go to. It comes before Lower quality for a heavy original, such as 4K at 60fps: decoding the original can be most of the work, so a smaller size may barely help.
- **Lower quality** is shown only when it may help: there's a lower one, and either the video is being re-encoded, or the connection or the device seems too slow. ⚠️ Not when Stash is only repackaging it, unless the connection is slow, as a smaller size has to be re-encoded.
  - It picks the next size down, in HLS if there is one, and names it: "Try 720p".
  - It's for this video only: `switchSceneStream()` doesn't change the saved quality.
  - ⚠️ Stash then counts the stream as picked by the user and stops falling back. If it fails, go back to the stream before.
- **Try again** remounts `ScenePlayer`, through an attempt number in its `key`, and goes back to the same place. ⚠️ Picking the same stream again with `switchSceneStream()` does nothing, as the selector ignores the one that's already picked.

### Rules

- Only for the current video, and not while it's paused, casting or in a background tab. ⚠️ Read `player.paused()`: Stash's player fires false `pause` and `seeking` events when it loads an MP4 or WebM stream from a new place.
- Each player's signals are collected from when it's made, as the next slide may have loaded, or failed, before it's current.
- A waiting message goes as soon as the video plays on. ⚠️ One for a video that stops repeatedly stays until it has played smoothly for 10 seconds, or is dismissed, or its buttons would keep vanishing.
- A message changes only if the evidence does, and stays for at least 2 seconds so it doesn't flicker.
- Video.js's own error text is hidden, including while the source selector is trying other streams.
- **Preview-only modes:** the preview is presented as the scene's direct stream, but with the original file's details. So note no speed, give no reason and don't offer a lower quality.

## Numbers in messages (part 2)

One small line, shown only when it backs up what the message says:

| Message                                                   | Number                                 |
| --------------------------------------------------------- | -------------------------------------- |
| Stash doesn't seem able to convert this video fast enough | Converting at about 0.7× playing speed |
| This video is arriving too slowly for this quality        | Needs about 20 Mbps, getting about 8   |
| This video is loading too slowly to play smoothly         | Loading at about 0.7× playing speed    |

- **Compared with the playback rate:** at 2×, a video loading at 1.5× still stops. Shown only when it's loading slower than it's being played.
- "Converting" is only for HLS and DASH, where chunk timings show the server's part. For MP4 and WebM we know only how fast the video loads.
- **Converting speed** is 2 seconds over the time between the starts of two chunks' responses, when both had to be waited for. Leave out the first after a start or a seek. ⚠️ Stash converts up to 15 chunks (30 seconds) ahead and then stops, so chunks that were ready say nothing about its speed.

Not shown:

- A progress bar, percentage or time remaining: Stash doesn't report a conversion's progress.
- "Wait 40 seconds and it'll play smoothly": Stash converts only about 30 seconds ahead, so waiting longer doesn't help a long video.
- A running count of the seconds waited, which makes the wait feel longer without helping.

## Details view (part 2)

Opened from a message, and also available for a video that plays well.

| Part         | What it shows                                                                                                                           |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| Original     | File type, codecs, resolution, frame rate and bitrate                                                                                   |
| Playing now  | "Original", "Stash's converted copy" or "Converted to 1080p (HLS)", and why                                                             |
| Loading      | Time taken to start, seconds loaded ahead, times it stopped, and the converting and connection speeds. One that isn't known is left out |
| If it failed | Stash's exact error                                                                                                                     |

It has a Copy button, for bug reports. ⚠️ Stash's errors can contain the whole ffmpeg command, with the file's path. So what's copied has the kind of failure and the status rather than the error's text, and leaves out the file's name, the video's title and the server's address.

## videojs-errors

Considered [videojs-errors](https://github.com/videojs/videojs-errors) (6.2.0) and decided against installing it. It mostly displays the browser's error codes, which can't tell converting from a slow connection. Its only check for slow loading is a 45-second timeout, and its reload button sets the source itself, bypassing Stash's source selector.

Worth borrowing: judging "stuck" by whether the playback position moves, clearing a message when playback recovers, allowing for background tabs, a button to load the video again, and technical details that can be expanded.

## Steps

### Part 1

1. Check the chunk timings on a real iPhone. ⚠️ They're the only sign of a slow conversion in Safari, and only desktop WebKit has been tried. Without them, its messages give no cause for a converted video that stops.
2. Check whether a preloaded slide whose first stream fails as it becomes current stays paused after moving to the next one. From reading the code it may, which would also hide any message.
3. Write the decision from signals to message as a function that knows nothing of the player, with a test for each row above.
4. Collect the signals from the player, and keep the recent connection speed.
5. Add the messages and their buttons.
6. Test the whole with a slow conversion, a slow connection, both at once, each failure, seeking, a short loop, and previews.
7. Document it in [video player](../video-player.md).

### Part 2

8. Check the converting speed and the test download against a few real servers.
9. Add the test download, the numbers and the Details view, and decide where the view is opened from when there's no message.
10. Add them to the docs.

## Left for later

- Typical start times for the library ("Originals: 0.4s, converted: 9s"), to show whether re-encoding files or changing hardware is worth it. It means storing measurements
- A setting to skip videos that need converting, or that take too long to start
- An icon on videos likely to be slow
- Changing quality automatically, which needs the same signals
