# Radio voices

`lines.json` holds every line that wingmen, CCAs and the carrier say. `build.py` speaks them with a computer voice, makes them sound
like a radio and writes two files that the game uses:

| File | What |
|---|---|
| `client/public/sound/radio.mp3` | All lines in one recording, 600 kB. It is fetched when the first flight starts |
| `client/src/radioClips.json` | Where each line starts, how long it is, and its words for the screen |

| Speaker | Who | Kokoro voice |
|---|---|---|
| `first`, `second` | Your two wingmen | `am_fenrir`, `bf_emma` |
| `cca` | Aircraft without a pilot | `af_kore`, with a metal echo |
| `base` | Carrier and tower | `am_michael` |

The radar plane has a recording of its own, so that the long one need not be made again: `radarplane.json`, spoken by `af_heart`, and by the
carrier's voice when it is lost, becomes `client/public/sound/radarplane.mp3` and `client/src/radarPlaneClips.json` with `build.py --radarplane`.

When each line is said is decided in `client/src/radio.ts`.

## The campaign

The story's lines are in `shared/src/story.ts`. `campaign.py` speaks them and writes `client/public/sound/campaign.mp3`, which is fetched with the
first mission, and `client/src/campaignClips.json`. `base`, `mako` and `juno` have the voices of `base`, `first` and `second` above.

| Speaker | Who | Kokoro voice |
|---|---|---|
| `tanker`, `bomber` | The crews of the tanker and the B-21 | `am_eric`, `af_sarah` |
| `reaper`, `cobra`, `comet`, `wraith` | The enemy aces | `bm_lewis`, `am_onyx`, `af_bella`, `bm_george` |

## Licence

The speech model is [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) v1.0 under the Apache License 2.0. Neither the model nor its
voices are part of this repository, only the finished recording.

## Rebuild

Get `model_quantized.onnx` and the `voices` folder from
[onnx-community/Kokoro-82M-v1.0-ONNX](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX), then

    pip install kokoro-onnx soundfile scipy
    python assets/radio/build.py model_quantized.onnx voices
    python assets/radio/campaign.py model_quantized.onnx voices

It needs ffmpeg and takes a few minutes.
