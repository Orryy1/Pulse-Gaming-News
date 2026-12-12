"""Offline build of the Pulse ident and editorial accents. No samples or runtime dependencies."""
from pathlib import Path
import hashlib
import json
import subprocess

import numpy as np
from scipy.signal import butter, lfilter, sosfilt


RATE = 48000
OUT = Path(__file__).resolve().parents[3] / "public" / "sfx" / "pulse"
OUT.mkdir(exist_ok=True, parents=True)
rng = np.random.default_rng(29175)
rights = []


def smooth(x):
    x = np.clip(x, 0, 1)
    return x*x*(3-2*x)


def build(role, length, key=None):
    root = {"D": 73.4162, "E": 82.4069, None: 0}[key]
    t = np.arange(round(RATE * length))/RATE
    mix = np.zeros((len(t), 2))

    def add(wave, pan=0):
        mix[:, 0] += wave*np.sqrt(1-pan)
        mix[:, 1] += wave*np.sqrt(1+pan)

    def strike(at, hz, amp, decay, pan=0, sweep=0, attack=.004):
        age = np.maximum(0, t-at)
        phase = 2*np.pi*hz*(age + sweep*.022*(1-np.exp(-age/.022)))
        env = smooth(age/attack)*np.exp(-age/decay)
        # Shorter upper partials keep the bell attacks legible on a small speaker.
        add(amp*env*(np.sin(phase) + .32*np.exp(-age/.066)*np.sin(2*phase)
                     + .12*np.exp(-age/.038)*np.sin(3.006*phase)), pan)

    def air(at, rise, fall, low, high, gain, pan=0):
        noise = rng.standard_normal(len(t))
        band = sosfilt(butter(2, [low, high], fs=RATE, btype='band', output='sos'), noise)
        env = smooth(1+(t-at)/rise)*np.exp(-np.maximum(t-at, 0)/fall)
        add(band*gain*env/np.std(band), pan)

    def click(at, gain, pan):
        air(at, .002, .009, 620, 6130, gain, pan)
        strike(at, 1370, gain*.72, .013, pan, .4, .001)

    if role == "slice":
        # Air passes the centre on the picture cut. A quieter return follows on the other side.
        pan = .75*np.tanh((t-.20)*10)
        air(.174, .17, .070, 110, 680, .33, pan)
        air(.200, .095, .028, 550, 2020, .164, pan)
        air(.206, .055, .097, 4500, 7600, .065, pan)
        click(.198, .22, .1)
        strike(.194, 103, .45, .092, sweep=1.7)
    elif role == "open":
        # Two dry pickups and an answering octave, with a centred chest note.
        click(.007, .26, -.3)
        strike(.008, root*4, .51, .118, -.18, .08)
        strike(.012, root*12, .115, .095, .37)
        air(.146, .14, .092, 320, 1830, .095, np.linspace(-.65, .65, len(t)))
        click(.166, .17, .25)
        strike(.168, root, 1.05, .182, sweep=1.52)
        strike(.168, 3*root, .45, .16)
        strike(.174, 6*root, .52, .202, .22, .01)
        strike(.183, 8*root, .38, .26, -.27)
        strike(.21, 12*root, .11, .21, .42)
    elif role == "rise":
        pan = .48*np.sin(7*t)
        for n, hz, peak in [(3, 680, .82), (6, 1540, .87), (8, 3400, .89)]:
            air(peak, peak, .056, hz/3, hz, .138, pan)
            add(.18*smooth(t/.9)**3*np.exp(-np.maximum(0, t-.89)/.117) *
                np.sin(2*np.pi*n*root*(.94*t + .06*t*t/1.8)), -pan)
        strike(.887, root*2, .30, .065, sweep=.44)
    else:
        # The same transient shape for all three cuts, but different materials and tails.
        bell = role == "win"
        soft = role == "chapter"
        air(.136, .125, .1, 130, 1060, .14)
        air(.150, .031, .19 if soft else .062, 400, 5440, .062 if soft else .104, .38)
        strike(.143, root, 1.42, .24 if soft else .146, sweep=1.76)
        strike(.142, root*2, .50, .154, sweep=.8)
        strike(.149, root*3, .35, .121, -.1)
        if soft:
            strike(.15, root*4, .28, .31, -.32, attack=.028)
            strike(.16, root*6, .22, .35, .32, attack=.035)
        else:
            click(.15, .29, -.11)
            click(.202, .085, .32)
        if bell:
            for i, harmonic in enumerate((4, 6, 8)):
                strike(.15+i*.069, root*harmonic, .46, .28, -.32+i*.32)
                strike(.15+i*.069, root*harmonic*2, .1, .21, .3-i*.28)
    # Cross-fed reflections; lows stay centred.
    direct = mix.copy()
    for k, delay in enumerate((.019, .031, .052, .087, .132, .168, .221)):
        offset = round(RATE*delay)
        mix[offset:] += direct[:-offset, ::-1 if k % 2 else 1]*.164*np.exp(-delay/.087)
    mix = sosfilt(butter(2, [36, 11000], fs=RATE, btype='band', output='sos'), mix, axis=0)
    mix *= (smooth(t/.002)*smooth((length-t)/.12))[:, None]
    # K-weighted 200 ms maximum, aligned with the gain convention of the channel's cue library.
    k = lfilter([1.53512486, -2.69169619, 1.19839281], [1, -1.69065929, .73248077], mix, axis=0)
    k = lfilter([1, -2, 1], [1, -1.99004745, .99007225], k, axis=0)
    power = np.cumsum(np.sum(k*k, axis=1))
    n = RATE//5
    loud = -.691 + 10*np.log10(np.max(power[n:]-power[:-n])/n)
    mix *= min(10**((-20-loud)/20), .67/np.max(np.abs(mix)))
    out = OUT / (role + ("-"+key if key else "") + ".mp3")
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "f32le", "-ar", str(RATE),
                    "-ac", "2", "-i", "pipe:0", "-map_metadata", "-1", "-b:a", "256k", str(out)],
                   input=mix.astype('<f4').tobytes(), check=True)
    rights.append({"file": "pulse/"+out.name, "sha256": hashlib.sha256(out.read_bytes()).hexdigest(),
                   "origin": "Original procedural synthesis, src/tools/sfxlab/pulse.py",
                   "licence": "Pulse Gaming original. No external recordings or samples.",
                   "finishing": "48 kHz stereo, K-weighted level match, 256 kbps MP3"})
    print(out.name, "peak at", round(np.argmax(np.max(abs(mix), axis=1))/RATE, 3),
          "s, dBFS", round(20*np.log10(np.max(abs(mix))), 1))


if __name__ == "__main__":
    build("slice", .58)
    for key_name in ("D", "E"):
        for sound, seconds in (("open", 1.39), ("rank", .93), ("chapter", 1.59), ("win", 1.72), ("rise", 1.28)):
            build(sound, seconds, key_name)
    (OUT / "rights.json").write_text(json.dumps({"schema": "pulse-audio-rights-v1", "sfx": rights}, indent=2)
                                      + "\n", encoding="utf-8", newline="\n")
