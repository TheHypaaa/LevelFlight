"""Speaks every line in lines.json and packs them into one sound file for the game.

Needs ffmpeg, `pip install kokoro-onnx soundfile scipy`, the Kokoro-82M model and its voices (see README.md):
    python assets/radio/build.py model_quantized.onnx voices_folder
Writes client/public/sound/radio.mp3 and client/src/radioClips.json, where each line has its start, its length and its text.
With `--radarplane` it does the same for radarplane.json, into radarplane.mp3 and radarPlaneClips.json.
"""
import glob, json, os, subprocess, sys, tempfile
import numpy as np, soundfile as sf
from scipy.signal import butter, resample_poly, sosfilt
from kokoro_onnx import Kokoro

HERE = os.path.dirname(os.path.abspath(__file__)); CLIENT = os.path.join(HERE, '..', '..', 'client')
RATE = 16000  # A radio carries nothing above 3.4 kHz
GAP = 0.25  # Silence between lines, because browsers start an MP3 up to 50 ms late
# Kokoro voice and speaking speed for each speaker.
SPEAKERS = {'first': ('am_fenrir', 1.2), 'second': ('bf_emma', 1.15), 'cca': ('af_kore', 1.05), 'base': ('am_michael', 1.12), 'radar': ('af_heart', 1.12)}
rng = np.random.default_rng(7)

def load(model, folder):
    voices = {os.path.basename(f)[:-4]: np.fromfile(f, dtype=np.float32).reshape(-1, 1, 256) for f in glob.glob(os.path.join(folder, '[ab][fm]_*.bin'))}
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, 'voices.npz'); np.savez(p, **voices); return Kokoro(model, p)

def trim(a, floor=0.012):
    loud = np.flatnonzero(np.abs(a) > floor); pad = int(0.02 * RATE); return a[max(0, loud[0] - pad): loud[-1] + pad * 3]

def radio(a, robot):
    """Make a clean voice sound like a cockpit radio: narrow band, squashed, a little hiss, and a click when the key is let go."""
    if robot:  # An aircraft without a pilot: a short comb echo and a slow ring give it a metal throat
        lag = int(0.0062 * RATE); b = a.copy()
        for k in range(1, 4): b[lag * k:] += a[:-lag * k] * 0.62 ** k
        a = b * (0.72 + 0.28 * np.sign(np.sin(2 * np.pi * 52 * np.arange(len(a)) / RATE)))
    band = butter(4, [330, 3300], 'bandpass', fs=RATE, output='sos'); a = sosfilt(band, a)
    a = np.tanh(a / np.sqrt(np.mean(a ** 2)) * 0.9)
    a = np.concatenate([np.zeros(int(0.03 * RATE)), a, np.zeros(int(0.03 * RATE))])
    hiss = rng.normal(0, 0.02, len(a)); tail = int(0.07 * RATE); click = rng.normal(0, 0.22, tail) * np.linspace(1, 0, tail) ** 1.5
    a = sosfilt(band, np.concatenate([a + hiss, click])); return a / np.abs(a).max() * 0.8

def main():
    plane = '--radarplane' in sys.argv; args = [a for a in sys.argv if a != '--radarplane']; script, track, table = ('radarplane.json', 'radarplane.mp3', 'radarPlaneClips.json') if plane else ('lines.json', 'radio.mp3', 'radioClips.json')
    k = load(args[1], args[2]); lines = json.load(open(os.path.join(HERE, script))); sound, clips, at = [np.zeros(int(GAP * RATE))], {}, GAP
    for who, said in lines.items():
        voice, speed = SPEAKERS[who]; clips[who] = {}
        for key, texts in said.items():
            clips[who][key] = []
            for text in texts:
                a, sr = k.create(text, voice=voice, speed=speed, lang='en-us'); a = radio(trim(resample_poly(a, RATE, sr)), who == 'cca')
                clips[who][key].append([round(at, 3), round(len(a) / RATE, 3), text]); n = int(np.ceil(GAP * RATE)); sound += [a, np.zeros(n)]; at += (len(a) + n) / RATE
    out = os.path.join(CLIENT, 'public', 'sound', track); os.makedirs(os.path.dirname(out), exist_ok=True)
    with tempfile.TemporaryDirectory() as d:
        wav = args[3] if len(args) > 3 else os.path.join(d, 'radio.wav'); sf.write(wav, np.concatenate(sound), RATE)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-c:a', 'libmp3lame', '-b:a', '32k', '-map_metadata', '-1', out], check=True)
    with open(os.path.join(CLIENT, 'src', table), 'w') as f:
        f.write('{\n' + ',\n'.join(f'  "{w}": {{\n' + ',\n'.join(f'    "{key}": {json.dumps(c)}' for key, c in said.items()) + '\n  }' for w, said in clips.items()) + '\n}\n')
    print(f'{sum(len(t) for s in lines.values() for t in s.values())} lines, {at:.0f} s, {os.path.getsize(out) / 1000:.0f} kB')

if __name__ == '__main__': main()
