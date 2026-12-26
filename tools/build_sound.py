#!/usr/bin/env python3
"""Turns a handful of crowd recordings into stadium-sized loops and one-shots (public/assets/sound).
Sources in tools/.cache/sound: Gregor Quendel, "Free Crowd Cheering Sounds" (CC-BY 4.0), and the CC0 hall applause. See README credits."""
import glob, os, subprocess, sys
import numpy as np
from scipy.signal import fftconvolve, butter, sosfilt
SR = 44100; here = os.path.dirname(os.path.abspath(__file__)); src = os.path.join(here, '.cache/sound'); out = os.path.join(here, '../public/assets/sound'); os.makedirs(out, exist_ok=True); R = np.random.default_rng(7)
def load(key):
    f = glob.glob(f'{src}/**/*{key}*', recursive=True)[0]; b = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True, check=True).stdout; return np.frombuffer(b, np.float32).reshape(-1, 2).astype(np.float64)
rms = lambda x: np.sqrt(np.mean(x ** 2)) + 1e-9
def speed(x, k): n = int(len(x) / k); t = np.arange(n) * k; i = np.clip(t.astype(int), 0, len(x) - 2); f = (t - i)[:, None]; return x[i] * (1 - f) + x[i + 1] * f
def band(x, lo, hi): return sosfilt(butter(2, [lo, hi], 'band', fs=SR, output='sos'), x, axis=0)
def room(x, t=2.0, wet=0.45):
    n = int(SR * t); e = np.exp(-np.arange(n) * 6.9 / n)[:, None] * R.standard_normal((n, 2)); e = band(e, 180, 4200); e[: int(SR * 0.03)] *= 0.2; e /= np.sqrt((e ** 2).sum(0)); w = np.stack([fftconvolve(x[:, c], e[:, c])[: len(x)] for c in (0, 1)], 1); return x * (1 - wet) + w * wet * rms(x) / rms(w)
def many(srcs, sec, n, spread=0.09, wrap=True):
    """n copies from different places, pitches and sides, so a stand full of people never repeats"""
    L = int(sec * SR); o = np.zeros((L, 2))
    for i in range(n):
        a = speed(srcs[i % len(srcs)], 1 + R.uniform(-spread, spread)); a = a / rms(a); a = np.roll(a, R.integers(len(a)), 0) if wrap else a; a = np.tile(a, (L // len(a) + 1, 1))[:L] if wrap else np.pad(a, ((0, max(0, L - len(a))), (0, 0)))[:L]
        p = R.uniform(0.15, 0.85); o += (a if i % 2 else a[:, ::-1]) * np.array([np.sqrt(1 - p), np.sqrt(p)]) * R.uniform(0.6, 1)
    return o
def loop(x, sec, f=2.5):
    L, F = int(sec * SR), int(f * SR); k = np.linspace(0, 1, F)[:, None]; y = x[:L].copy(); y[:F] = x[:F] * np.sqrt(k) + x[L:L + F] * np.sqrt(1 - k); return y
def save(name, x, level, kb=80):
    x = band(x, 70, 11000); x *= level / rms(x); x = np.tanh(x * 1.15) / 1.15
    p = subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-b:a', f'{kb}k', f'{out}/{name}.mp3'], input=x.astype(np.float32).tobytes(), check=True); print(name, f'{len(x)/SR:.1f}s', os.path.getsize(f'{out}/{name}.mp3') // 1024, 'KB', f'peak {np.abs(x).max():.2f}')
def voices(sec, n, f0a, f0b, forms_a, forms_b, spread):
    """a stand drawing breath: many voices sliding on one vowel"""
    L = int(sec * SR); t = np.arange(L) / SR; o = np.zeros((L, 2))
    for _ in range(n):
        d = R.gamma(2, spread / 2); u = np.clip((t - d) / (sec * 0.62), 0, 1); base = R.choice([1, 1, 1, 1.85]) * R.lognormal(0, 0.16); f = base * (f0a + (f0b - f0a) * u ** 1.4) * (1 + 0.012 * np.sin(2 * np.pi * R.uniform(4, 6.5) * t + R.uniform(0, 6))); ph = 2 * np.pi * np.cumsum(f) / SR; v = np.zeros(L); fa, fb = np.array(forms_a), np.array(forms_b); sc = R.uniform(0.92, 1.14)
        for h in range(1, 19):
            fh = f * h; g = np.zeros(L)
            for j, bw in enumerate((90, 120, 190)): c = (fa[j] + (fb[j] - fa[j]) * u) * sc; g += [1, 0.55, 0.12][j] / (1 + ((fh - c) / bw) ** 2)
            v += np.sin(ph * h + R.uniform(0, 6)) * g / h ** 0.35
        v += 0.05 * R.standard_normal(L) * 0.6; e = np.clip((t - d) / 0.12, 0, 1) * np.exp(-np.clip(t - d - sec * 0.3, 0, None) * R.uniform(2.2, 4)); p = R.uniform(0, 1); o += (v * e)[:, None] * np.array([np.sqrt(1 - p), np.sqrt(p)]) * R.uniform(0.4, 1)
    return o
A = {k: load(k) for k in ('10 - Ambience', '07 - Soft', '05 - Soft', '06 - Soft', '08 - Rhythmic', '03 - Strong', '04 - Strong', '01 - Strong', 'applause')}
bed = many([A['10 - Ambience'], A['07 - Soft'], A['10 - Ambience'], A['05 - Soft']], 27, 9); save('bed', loop(room(bed, 2.4, 0.5), 24), 0.12, 72)
rise = many([A['05 - Soft'], A['06 - Soft'], A['03 - Strong']], 17, 8); save('rise', loop(room(rise, 2.2, 0.45), 14), 0.16, 72)
ch = A['08 - Rhythmic']; L = int(16 * SR); c = np.zeros((L, 2))
for i in range(6): d = int(R.uniform(0, 0.05) * SR); x = ch[d:d + L]; c[: len(x)] += (x if i % 2 else x[:, ::-1]) / rms(x) * R.uniform(0.5, 1)
save('chant', room(c, 1.9, 0.45), 0.13, 72)
roar = many([A['03 - Strong'], A['04 - Strong'], A['01 - Strong']], 9, 12, 0.11); t = np.arange(len(roar)) / SR; e = (1 - np.exp(-t / 0.16)) * (0.35 + 0.65 * np.exp(-np.clip(t - 2.6, 0, None) / 2.6)) * np.clip((9 - t) / 2.2, 0, 1); roar = room(roar, 2.4, 0.4) * e[:, None]; cry = voices(9, 90, 210, 175, (650, 1080, 2500), (600, 1000, 2450), 0.3); roar += cry * 0.35 * rms(roar) / rms(cry); save('roar', roar, 0.21, 88)
save('ooh', room(voices(2.6, 170, 235, 150, (430, 860, 2400), (340, 720, 2300), 0.16), 2.2, 0.5), 0.13, 72)
save('groan', room(voices(2.8, 170, 205, 118, (640, 1040, 2450), (430, 820, 2350), 0.24), 2.2, 0.5), 0.12, 72)
ap = many([A['applause']], 7, 3, 0.05); t = np.arange(len(ap)) / SR; save('clap', ap * (np.clip(t / 0.5, 0, 1) * np.clip((7 - t) / 3.5, 0, 1))[:, None], 0.09, 72)
