#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""스피릿 로얄 — 자작 BGM 2곡 렌더러 (외부 음원·샘플 없음)

  audio/royale-lobby.mp3   「왕좌의 문」  (로비 · 84 BPM · Am-F-C-G)
  audio/royale-battle.mp3  「스피릿 로얄」 (전투 · 132 BPM · Dm-Bb-F-C)

numpy 로 악기를 직접 합성하고, 짧은 딜레이 리버브와 리미터를 거쳐
imageio_ffmpeg 의 ffmpeg 로 MP3(160k) 인코딩한다. 기존 audio/*.mp3 는 건드리지 않는다.

사용:  python3 render_royale_bgm.py [lobby|battle|all]
"""
import os
import subprocess
import sys
import wave

import numpy as np
import imageio_ffmpeg

SR = 44100
rng = np.random.default_rng(20261129)

NOTE = {'C': 0, 'C#': 1, 'Db': 1, 'D': 2, 'D#': 3, 'Eb': 3, 'E': 4, 'F': 5,
        'F#': 6, 'Gb': 6, 'G': 7, 'G#': 8, 'Ab': 8, 'A': 9, 'A#': 10, 'Bb': 10, 'B': 11}


def freq(name, octave):
    return 440.0 * (2 ** ((NOTE[name] + 12 * (octave - 4) - 9) / 12.0))


def tone(f, dur, kind='saw', amp=0.2, detune=0.0, harmonics=6):
    n = max(1, int(SR * dur))
    t = np.arange(n) / SR
    f = f * (1 + detune)
    if kind == 'sine':
        w = np.sin(2 * np.pi * f * t)
    elif kind == 'tri':
        w = 2 / np.pi * np.arcsin(np.sin(2 * np.pi * f * t))
    elif kind == 'square':
        w = np.sign(np.sin(2 * np.pi * f * t))
    else:  # saw (밴드 제한)
        w = np.zeros(n)
        for k in range(1, harmonics + 1):
            w += (1.0 / k) * np.sin(2 * np.pi * f * k * t)
        w *= 2 / np.pi
    return w * amp


def adsr(n, a=0.01, d=0.1, s=0.7, r=0.2):
    t = np.arange(n) / SR
    dur = n / SR
    env = np.ones(n) * s
    ai = max(1, int(a * SR))
    di = max(1, int(d * SR))
    ri = max(1, int(r * SR))
    env[:ai] = np.linspace(0, 1, ai)
    env[ai:ai + di] = np.linspace(1, s, len(env[ai:ai + di])) if di else s
    if ri < n:
        env[-ri:] = np.linspace(env[-ri], 0, ri)
    return np.clip(env, 0, 1)


def add(buf, start_s, wave):
    i = int(start_s * SR)
    if i >= len(buf):
        return
    j = min(len(buf), i + len(wave))
    buf[i:j] += wave[:j - i]


def pluck(f, dur, amp=0.16):
    n = int(SR * dur)
    w = tone(f, dur, 'tri', amp) * adsr(n, 0.004, 0.18, 0.35, dur * 0.5)
    return w


def pad(f, dur, amp=0.10):
    n = int(SR * dur)
    w = tone(f, dur, 'saw', amp, -0.003, 4) + tone(f, dur, 'saw', amp * 0.8, 0.0035, 4)
    return w * adsr(n, 0.5, 0.6, 0.85, min(1.2, dur * 0.5))


def bass(f, dur, amp=0.22):
    n = int(SR * dur)
    w = tone(f, dur, 'tri', amp) + tone(f, dur, 'sine', amp * 0.7)
    return w * adsr(n, 0.01, 0.12, 0.8, 0.18)


def lead(f, dur, amp=0.13):
    n = int(SR * dur)
    w = tone(f, dur, 'saw', amp, 0.0, 8) + tone(f, dur, 'square', amp * 0.25)
    return w * adsr(n, 0.02, 0.2, 0.68, 0.22)


def kick(amp=0.55, dur=0.24):
    n = int(SR * dur)
    t = np.arange(n) / SR
    f = 120 * np.exp(-t * 18) + 44
    w = np.sin(2 * np.pi * np.cumsum(f) / SR)
    return w * (np.exp(-t * 13)) * amp


def snare(amp=0.26, dur=0.16):
    n = int(SR * dur)
    t = np.arange(n) / SR
    noise = rng.uniform(-1, 1, n)
    body = np.sin(2 * np.pi * 190 * t) * 0.4
    return (noise * 0.8 + body) * np.exp(-t * 26) * amp


def hat(amp=0.10, dur=0.05):
    n = int(SR * dur)
    t = np.arange(n) / SR
    noise = rng.uniform(-1, 1, n)
    # 간이 하이패스
    noise = np.diff(np.concatenate([[0], noise]))
    return noise * np.exp(-t * 70) * amp


def reverb(x, mix=0.22):
    out = x.copy()
    for d, g in [(0.137, 0.20), (0.211, 0.15), (0.311, 0.11), (0.457, 0.07)]:
        k = int(d * SR)
        if k < len(x):
            out[k:] += x[:-k] * g
    return x * (1 - mix) + out * mix


def limiter(x, peak=0.92):
    m = np.max(np.abs(x)) or 1
    x = x / m * peak
    return np.tanh(x * 1.05) / np.tanh(1.05) * peak


def loop_trim(x, total):
    """정확히 한 마디 단위 길이로 잘라 이음매를 맞춘다(앞뒤 8ms 페이드)."""
    n = int(total * SR)
    x = x[:n].copy()
    f = int(0.008 * SR)
    if len(x) > 2 * f:
        x[:f] *= np.linspace(0, 1, f)
        x[-f:] *= np.linspace(1, 0, f)
    return x


def write_out(name, left, right):
    os.makedirs('audio', exist_ok=True)
    path = 'audio/%s.mp3' % name
    stereo = np.stack([left, right], axis=1)
    pcm = (np.clip(stereo, -1, 1) * 32767).astype('<i2')
    wav = '/tmp/%s.wav' % name
    with wave.open(wav, 'wb') as f:
        f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR)
        f.writeframes(pcm.tobytes())
    ff = imageio_ffmpeg.get_ffmpeg_exe()
    cmd = [ff, '-y', '-loglevel', 'error', '-f', 'wav', '-i', wav,
           '-codec:a', 'libmp3lame', '-b:a', '160k', path]
    subprocess.run(cmd, check=True)
    print('wrote', path, os.path.getsize(path), 'bytes', round(len(left) / SR, 2), 's')


def build_lobby():
    bpm = 84.0
    beat = 60.0 / bpm
    bar = beat * 4
    prog = [('A', 3, ['A', 'C', 'E'], 'Am'), ('F', 3, ['F', 'A', 'C'], 'F'),
            ('C', 3, ['C', 'E', 'G'], 'C'), ('G', 3, ['G', 'B', 'D'], 'G')]
    bars = 24
    total = bar * bars
    n = int(total * SR) + SR
    mel = np.zeros(n); padb = np.zeros(n); bs = np.zeros(n); dr = np.zeros(n)
    for b in range(bars):
        root, octv, ch, nm = prog[b % 4]
        t0 = b * bar
        for k in range(2):
            st = t0 + k * bar / 2
            for i, cn in enumerate(ch):
                add(padb, st, pad(freq(cn, octv + (1 if i == 0 else 0)), bar / 2, 0.055))
            add(bs, st, bass(freq(root, octv - 1), bar / 2 * 0.92, 0.16))
        # 아르페지오 8분
        seq = [ch[0], ch[1], ch[2], ch[1], ch[2], ch[0], ch[2], ch[1]]
        for i in range(8):
            st = t0 + i * beat / 2
            add(mel, st, pluck(freq(seq[i], octv + 1), beat * 0.9, 0.10))
        # 멜로디 4마디에 한 번
        if b % 4 == 3:
            line = [(2, ch[2]), (2.5, ch[1]), (3, ch[0]), (3.5, ch[1])]
            for bt, cn in line:
                add(mel, t0 + bt * beat, lead(freq(cn, octv + 2), beat * 0.9, 0.075))
        add(dr, t0, kick(0.35))
        add(dr, t0 + 2 * beat, kick(0.28))
        for i in range(8):
            add(dr, t0 + i * beat / 2, hat(0.05 if i % 2 else 0.075))
    mix = reverb(padb + mel + bs + dr, 0.3)
    mix = loop_trim(limiter(mix, 0.88), total)
    left = mix
    right = np.roll(mix, int(0.003 * SR))
    write_out('royale-lobby', left, right)


def build_battle():
    bpm = 132.0
    beat = 60.0 / bpm
    bar = beat * 4
    prog = [('D', 3, ['D', 'F', 'A'], 'Dm'), ('A#', 2, ['Bb', 'D', 'F'], 'Bb'),
            ('F', 3, ['F', 'A', 'C'], 'F'), ('C', 3, ['C', 'E', 'G'], 'C')]
    bars = 32
    total = bar * bars
    n = int(total * SR) + SR
    leadb = np.zeros(n); padb = np.zeros(n); bs = np.zeros(n); dr = np.zeros(n)
    melody = {
        0: [(0, 'D', 4, .5), (0.5, 'F', 4, .5), (1, 'A', 4, 1), (2, 'G', 4, .5), (2.5, 'F', 4, .5), (3, 'E', 4, 1)],
        1: [(0, 'D', 4, .5), (0.5, 'F', 4, .5), (1, 'A', 4, 1), (2, 'C', 5, .5), (2.5, 'A', 4, .5), (3, 'F', 4, 1)],
        2: [(0, 'C', 5, .5), (0.5, 'A', 4, .5), (1, 'F', 4, 1), (2, 'G', 4, .5), (2.5, 'A', 4, .5), (3, 'C', 5, 1)],
        3: [(0, 'B', 4, 1), (1, 'G', 4, 1), (2, 'A', 4, .5), (2.5, 'G', 4, .5), (3, 'E', 4, 1)]
    }
    for b in range(bars):
        root, octv, ch, nm = prog[b % 4]
        t0 = b * bar
        for i, cn in enumerate(ch):
            add(padb, t0, pad(freq(cn, octv), bar, 0.045))
        # 베이스 8분
        for i in range(8):
            f = freq(root, octv - 1 if i % 4 else octv)
            add(bs, t0 + i * beat / 2, bass(f, beat * 0.45, 0.20))
        # 드럼
        add(dr, t0, kick(0.5))
        add(dr, t0 + beat * 1.5, kick(0.34))
        add(dr, t0 + beat * 2, kick(0.5))
        add(dr, t0 + beat, snare(0.22))
        add(dr, t0 + beat * 3, snare(0.24))
        for i in range(8):
            add(dr, t0 + i * beat / 2, hat(0.06 if i % 2 else 0.085))
        if b >= 4:
            for bt, cn, oc, ln in melody[b % 4]:
                add(leadb, t0 + bt * beat, lead(freq(cn, oc), beat * ln * 0.92, 0.085))
        # 4마디마다 상승 효과
        if b % 8 == 7:
            for i in range(4):
                add(leadb, t0 + (3 + i * 0.25) * beat, lead(freq(ch[i % 3], octv + 2), beat * 0.22, 0.06))
    mix = reverb(padb + leadb + bs + dr, 0.18)
    mix = loop_trim(limiter(mix, 0.9), total)
    left = mix
    right = np.roll(mix, int(0.006 * SR))
    write_out('royale-battle', left, right)


if __name__ == '__main__':
    what = sys.argv[1] if len(sys.argv) > 1 else 'all'
    if what in ('lobby', 'all'):
        build_lobby()
    if what in ('battle', 'all'):
        build_battle()
