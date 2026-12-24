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

When each line is said is decided in `client/src/radio.ts`.

## Licence

The speech model is [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) v1.0 under the Apache License 2.0. Neither the model nor its
voices are part of this repository, only the finished recording.

## Rebuild

Get `model_quantized.onnx` and the `voices` folder from
[onnx-community/Kokoro-82M-v1.0-ONNX](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX), then

    pip install kokoro-onnx soundfile scipy
    python assets/radio/build.py model_quantized.onnx voices

It needs ffmpeg and takes about a minute.
