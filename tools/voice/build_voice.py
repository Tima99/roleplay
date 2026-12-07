#!/usr/bin/env python3
"""Render every spoken line (js/lines.js) to public/audio/vo/<key>.ogg.

Offline and free: Piper TTS (the piper-tts Python package, 1.5+) with the
"en_GB-vctk-medium" voice (VCTK corpus, CC BY 4.0), encoded to Ogg Opus with
libsndfile. Nothing is sent anywhere; the voice is cached in tools/voice/.cache.

    npm run build:voice          # only new / changed lines
    npm run build:voice -- --all # re-render everything

Needs: node (to read js/lines.js) and tools/voice/.venv with piper-tts,
soundfile and numpy:
    python3 -m venv tools/voice/.venv
    tools/voice/.venv/bin/pip install piper-tts soundfile numpy
The voice model downloads on first run.
"""
import json
import os
import subprocess
import sys
import urllib.request

import numpy as np
import soundfile as sf
from piper_tts import PiperVoice, SynthesisConfig

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
CACHE = os.path.join(HERE, '.cache')
OUT = os.path.join(ROOT, 'public', 'audio', 'vo')
VOICE = 'en_GB-vctk-medium'
VOICE_URL = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_GB/vctk/medium/'
RATE = 24000   # Opus-friendly sample rate


def fetch(url, path):
    if not os.path.exists(path):
        print('downloading', os.path.basename(path), '…')
        urllib.request.urlretrieve(url, path + '.part')
        os.rename(path + '.part', path)


def ensure_voice():
    os.makedirs(CACHE, exist_ok=True)
    for f in (VOICE + '.onnx', VOICE + '.onnx.json', 'MODEL_CARD'):
        fetch(VOICE_URL + f, os.path.join(CACHE, f if f != 'MODEL_CARD' else VOICE + '.MODEL_CARD'))
    return os.path.join(CACHE, VOICE + '.onnx')


def main():
    rebuild = '--all' in sys.argv
    model = ensure_voice()
    speakers = json.load(open(model + '.json'))['speaker_id_map']
    js = "import('./js/lines.js').then((m) => process.stdout.write(JSON.stringify({ voices: m.VOICES, lines: m.allLines() })))"
    data = json.loads(subprocess.check_output(['node', '-e', js], cwd=ROOT))
    voices, lines = data['voices'], data['lines']
    os.makedirs(OUT, exist_ok=True)
    todo = [l for l in lines if rebuild or not os.path.exists(os.path.join(OUT, l['key'] + '.ogg'))]
    print(f'{len(lines)} lines, {len(todo)} to render')
    voice = PiperVoice.load(model)
    for i, l in enumerate(todo):
        v = voices[l['voice']]
        cfg = SynthesisConfig(speaker_id=speakers[v['speaker']], length_scale=1 / v.get('rate', 1.0), sentence_silence=0.15)
        chunks = list(voice.synthesize(l['text'], cfg))
        sr = chunks[0].sample_rate
        audio = np.concatenate([c.audio_float_array for c in chunks]).astype(np.float32)
        n = int(round(len(audio) * RATE / sr))
        audio = np.interp(np.linspace(0, len(audio) - 1, n), np.arange(len(audio)), audio).astype(np.float32)
        peak = float(np.max(np.abs(audio))) or 1.0
        audio *= min(1.0, 0.89 / peak)                                          # normalise to about -1 dBFS
        audio = np.concatenate([np.zeros(int(RATE * 0.05), np.float32), audio, np.zeros(int(RATE * 0.1), np.float32)])
        sf.write(os.path.join(OUT, l['key'] + '.ogg'), audio, RATE, format='OGG', subtype='OPUS')
        if (i + 1) % 20 == 0 or i + 1 == len(todo):
            print(f'  {i + 1}/{len(todo)}')
    # manifest: key -> duration (s), for lip sync and bubble timing
    manifest = {}
    for l in lines:
        path = os.path.join(OUT, l['key'] + '.ogg')
        if os.path.exists(path):
            manifest[l['key']] = round(sf.info(path).duration, 2)
    keep = set(manifest) | {'manifest'}
    for f in os.listdir(OUT):                                                 # drop lines no longer in the script
        if f.endswith('.ogg') and f[:-4] not in keep:
            os.remove(os.path.join(OUT, f))
    json.dump(manifest, open(os.path.join(OUT, 'manifest.json'), 'w'), indent=0, sort_keys=True)
    total = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT))
    print(f'done: {len(manifest)} lines, {sum(manifest.values()) / 60:.1f} min of speech, {total / 1e6:.1f} MB')


if __name__ == '__main__':
    main()
