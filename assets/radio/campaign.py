"""Speaks the story of the campaign, which is written in shared/src/story.ts, and packs it into one sound file.

Needs what build.py needs, and Node 22 to read the lines:
    python assets/radio/campaign.py model_quantized.onnx voices_folder
Writes client/public/sound/campaign.mp3 and client/src/campaignClips.json, where each line has its start, its length and its text.
"""
import json, os, subprocess, sys, tempfile
import numpy as np, soundfile as sf
from scipy.signal import resample_poly
from build import CLIENT, GAP, HERE, RATE, load, radio, trim

# Kokoro voice and speaking speed for each speaker. The ones that also speak in ordinary matches sound the same there.
SPEAKERS = {
    'base': ('am_michael', 1.08), 'mako': ('am_fenrir', 1.14), 'juno': ('bf_emma', 1.1), 'tanker': ('am_eric', 1.05), 'bomber': ('af_sarah', 1.08),
    'reaper': ('bm_lewis', 1.0), 'cobra': ('am_onyx', 1.12), 'comet': ('af_bella', 1.2), 'wraith': ('bm_george', 0.95),
}

def main():
    story = os.path.join(HERE, '..', '..', 'shared', 'src', 'story.ts')
    lines = json.loads(subprocess.run(['node', '--input-type=module', '-e', 'const { STORY } = await import(process.argv[1]); console.log(JSON.stringify(STORY));', os.path.abspath(story)], check=True, capture_output=True, text=True).stdout)
    k = load(sys.argv[1], sys.argv[2]); sound, clips, at = [np.zeros(int(GAP * RATE))], {}, GAP
    for key, (who, text) in lines.items():
        voice, speed = SPEAKERS[who]; a, sr = k.create(text, voice=voice, speed=speed, lang='en-us'); a = radio(trim(resample_poly(a, RATE, sr)), False)
        clips[key] = [round(at, 3), round(len(a) / RATE, 3), text]; n = int(np.ceil(GAP * RATE)); sound += [a, np.zeros(n)]; at += (len(a) + n) / RATE
    out = os.path.join(CLIENT, 'public', 'sound', 'campaign.mp3')
    with tempfile.TemporaryDirectory() as d:
        wav = os.path.join(d, 'campaign.wav'); sf.write(wav, np.concatenate(sound), RATE)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-c:a', 'libmp3lame', '-b:a', '32k', '-map_metadata', '-1', out], check=True)
    with open(os.path.join(CLIENT, 'src', 'campaignClips.json'), 'w') as f:
        f.write('{\n' + ',\n'.join(f'  "{key}": {json.dumps(c)}' for key, c in clips.items()) + '\n}\n')
    print(f'{len(clips)} lines, {at:.0f} s, {os.path.getsize(out) / 1000:.0f} kB')

if __name__ == '__main__': main()
