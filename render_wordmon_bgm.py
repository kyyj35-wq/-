#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""워드몬 배틀(wordmon.html) 전용 자작 BGM 4곡 — 2026-12-05 (v2.0.0)

  audio/wordmon-home.mp3     홈·파티·도감·미션·우편   F장조  96BPM 16마디  따뜻하고 포근한 단어 숲
  audio/wordmon-explore.mp3  탐험·던전·레이드 선택    D장조 116BPM 16마디  발걸음이 가벼운 모험
  audio/wordmon-battle.mp3   일반 배틀·AI·온라인 대전  A단조 150BPM 16마디  긴장감 있는 턴제 배틀
  audio/wordmon-boss.mp3     레이드·일일 보스·협동    C단조 138BPM 16마디  웅장하고 무거운 결전

원칙
- 네 곡 모두 이 게임을 위해 새로 작곡했다(멜로디·화성 진행·리듬 전부 새로 작성).
  악기 합성 함수만 duel BGM 렌더러의 것을 빌려 쓴다(같은 신스 엔진).
- 버퍼 길이가 정확히 마디 수에 맞고, 음의 꼬리는 모듈러로 감겨 심리스 루프가 된다.
- RMS -13dB 목표, 피크 -0.5dB 이하 소프트 리미터.
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from render_duel_bgm import (  # noqa: E402  (악기·믹싱 유틸만 재사용)
    SR, m2f, Track, piano, glock, bell, pad, strings, stacc, cello, brass,
    choir, pizz, synth_lead, bass_saw, sub_bass, kick, snare, hat, crash,
    timpani, clap, make_ir, circular_reverb, master, save_wav, to_mp3, report,
)


def place_chords(T, bars, chords, inst, vol, oct_shift=0, dur_mult=1.0, pan=0.0, every=4.0):
    """4분음표 단위로 코드톤을 깔아 준다. chords 는 [(midi,...), ...] 를 마디마다 반복."""
    for b in range(bars):
        chord = chords[b % len(chords)]
        for i, m in enumerate(chord):
            T.place(inst(m2f(m + oct_shift), T.spb * every * dur_mult, vol), b * every, pan=pan + (i - 1) * 0.06)


# ---------------------------------------------------------------------------
# 1) home — F장조 96BPM, 따뜻한 단어 숲
# ---------------------------------------------------------------------------
def build_home():
    bpm = 96
    T = Track(16, bpm, 4)
    spb = T.spb
    # F - Dm - Bb - C
    chords = [(53, 57, 60, 65), (50, 53, 57, 62), (46, 50, 53, 58), (48, 52, 55, 60)]
    # 피아노 아르페지오 (8분음표)
    for b in range(16):
        ch = chords[b % 4]
        seq = [ch[0], ch[1], ch[2], ch[3], ch[2], ch[1], ch[2], ch[3]]
        for i, m in enumerate(seq):
            T.place(piano(m2f(m + 12), spb * 0.9, 0.105 if i % 2 == 0 else 0.075), b * 4 + i * 0.5, pan=-0.15)
    # 패드 (마디 지속)
    for b in range(16):
        ch = chords[b % 4]
        for m in ch[:3]:
            T.place(pad(m2f(m), spb * 4, 0.045), b * 4, pan=0.0)
    # 멜로디 (8마디 × 2)
    mel = [
        (0, 0, 1.5, 69), (0, 1.5, 0.5, 72), (0, 2, 1.0, 77), (0, 3, 1.0, 76),
        (1, 0, 1.0, 74), (1, 1, 1.0, 72), (1, 2, 2.0, 69),
        (2, 0, 1.5, 70), (2, 1.5, 0.5, 74), (2, 2, 1.0, 77), (2, 3, 1.0, 79),
        (3, 0, 2.0, 77), (3, 2, 1.0, 72), (3, 3, 1.0, 74),
        (4, 0, 1.5, 69), (4, 1.5, 0.5, 72), (4, 2, 1.0, 77), (4, 3, 1.5, 81),
        (5, 1, 0.5, 79), (5, 1.5, 0.5, 77), (5, 2, 2.0, 74),
        (6, 0, 1.0, 72), (6, 1, 1.0, 74), (6, 2, 1.0, 77), (6, 3, 1.0, 79),
        (7, 0, 2.0, 77), (7, 2, 2.0, 72),
    ]
    for rep in (0, 1):
        for (bar, beat, dur, m) in mel:
            b0 = (rep * 8 + bar) * 4 + beat
            d = dur * spb
            T.place(bell(m2f(m), d * 1.15, 0.075), b0, pan=0.18)
            T.place(piano(m2f(m), d, 0.09), b0, pan=-0.05)
    # 부드러운 베이스
    for b in range(16):
        root = chords[b % 4][0]
        T.place(sub_bass(m2f(root - 12), spb * 3.6, 0.15), b * 4)
    # 가벼운 셰이커
    for i in range(16 * 8):
        T.place(hat(0.035 if i % 2 else 0.05, 0.04), i * 0.5 + 0.25, pan=0.3)
    L = T.buf()
    ir = make_ir(1.9, 0.55, seed=101, damp=6200)
    wet = np.stack([circular_reverb(L[:, 0], ir), circular_reverb(L[:, 1], ir)], axis=1)
    return master(L * 0.88 + wet * 0.22)


# ---------------------------------------------------------------------------
# 2) explore — D장조 116BPM, 가벼운 모험
# ---------------------------------------------------------------------------
def build_explore():
    bpm = 116
    T = Track(16, bpm, 4)
    spb = T.spb
    # D - Bm - G - A
    chords = [(50, 54, 57, 62), (47, 50, 54, 59), (43, 47, 50, 55), (45, 49, 52, 57)]
    # 피치카토 베이스 8분음표
    for b in range(16):
        root = chords[b % 4][0]
        for i in range(8):
            m = root + (12 if i % 4 == 3 else 0)
            T.place(pizz(m2f(m), spb * 0.45, 0.16 if i % 2 == 0 else 0.11), b * 4 + i * 0.5, pan=-0.1)
    # 스타카토 스트링 오스티나토
    for b in range(16):
        ch = chords[b % 4]
        for i in range(4):
            m = ch[(i + b) % 3] + 12
            T.place(stacc(m2f(m), spb * 0.22, 0.07, brightness=3200), b * 4 + i + 0.5, pan=0.22)
    # 멜로디 — 리드 신스 + 글로켄
    mel = [
        (0, 0, 1.0, 74), (0, 1, 1.0, 76), (0, 2, 1.0, 78), (0, 3, 1.0, 81),
        (1, 0, 1.5, 78), (1, 1.5, 0.5, 76), (1, 2, 2.0, 74),
        (2, 0, 1.0, 71), (2, 1, 1.0, 74), (2, 2, 1.0, 78), (2, 3, 1.0, 79),
        (3, 0, 2.0, 76), (3, 2, 1.0, 74), (3, 3, 1.0, 71),
        (4, 0, 1.0, 74), (4, 1, 1.0, 76), (4, 2, 1.0, 78), (4, 3, 1.0, 81),
        (5, 0, 1.5, 83), (5, 1.5, 0.5, 81), (5, 2, 2.0, 78),
        (6, 0, 1.0, 79), (6, 1, 1.0, 78), (6, 2, 1.0, 76), (6, 3, 1.0, 74),
        (7, 0, 2.5, 76), (7, 2.5, 0.5, 71),
    ]
    for rep in (0, 1):
        for (bar, beat, dur, m) in mel:
            b0 = (rep * 8 + bar) * 4 + beat
            d = dur * spb
            T.place(synth_lead(m2f(m), d * 0.95, 0.055, bright=3000, shape="tri", vib=0.003), b0, pan=0.02)
            T.place(glock(m2f(m + 12), d * 0.8, 0.035), b0 + 0.02, pan=0.25)
    # 패드 반주
    for b in range(16):
        for m in chords[b % 4][:3]:
            T.place(pad(m2f(m), spb * 4, 0.032, brightness=1900), b * 4)
    # 리듬: 킥+셰이커, 2·4박 클랩
    for b in range(16):
        for i in range(4):
            if i in (0, 2):
                T.place(kick(0.3, 0.22, f0=140, f1=48, decay=0.08), b * 4 + i)
            else:
                T.place(clap(0.075, 0.12), b * 4 + i)
        for i in range(8):
            T.place(hat(0.045 if i % 2 else 0.065, 0.035), b * 4 + i * 0.5, pan=0.25)
    L = T.buf()
    ir = make_ir(1.6, 0.45, seed=202, damp=7000)
    wet = np.stack([circular_reverb(L[:, 0], ir), circular_reverb(L[:, 1], ir)], axis=1)
    return master(L * 0.9 + wet * 0.18)


# ---------------------------------------------------------------------------
# 3) battle — A단조 150BPM, 턴제 배틀
# ---------------------------------------------------------------------------
def build_battle():
    bpm = 150
    T = Track(16, bpm, 4)
    spb = T.spb
    # Am - F - C - G
    chords = [(45, 48, 52, 57), (41, 45, 48, 53), (48, 52, 55, 60), (43, 47, 50, 55)]
    # 8분음표 베이스
    for b in range(16):
        root = chords[b % 4][0]
        pat = [0, 0, 12, 0, 7, 0, 12, 10]
        for i, off in enumerate(pat):
            T.place(bass_saw(m2f(root - 12 + off), spb * 0.42, 0.17), b * 4 + i * 0.5, pan=-0.05)
    # 스타카토 스트링 리프
    riff = [(0, 0), (0, 1.5), (0, 2), (0, 3), (1, 0.5), (1, 1), (1, 2), (1, 3), (2, 0), (2, 1), (2, 1.5), (2, 2.5), (3, 0), (3, 1.5), (3, 2), (3, 3)]
    for rep in range(4):
        for (bar, beat) in riff:
            ch = chords[(rep * 4 + bar) % 4]
            m = ch[(int(beat) + bar) % 3] + 12
            T.place(stacc(m2f(m), spb * 0.2, 0.075, brightness=3400), (rep * 4 + bar) * 4 + beat, pan=0.25)
    # 멜로디 — 4마디 패턴 × 4
    mel = [
        (0, 0, 0.5, 69), (0, 0.5, 0.5, 72), (0, 1, 1.0, 76), (0, 2, 0.5, 74), (0, 2.5, 0.5, 72), (0, 3, 1.0, 69),
        (1, 0, 1.0, 72), (1, 1, 0.5, 74), (1, 1.5, 0.5, 76), (1, 2, 2.0, 77),
        (2, 0, 0.5, 76), (2, 0.5, 0.5, 76), (2, 1, 1.0, 74), (2, 2, 0.5, 72), (2, 2.5, 0.5, 74), (2, 3, 1.0, 76),
        (3, 0, 1.5, 74), (3, 1.5, 0.5, 72), (3, 2, 2.0, 71),
    ]
    for rep in range(4):
        for (bar, beat, dur, m) in mel:
            b0 = (rep * 4 + bar) * 4 + beat
            T.place(synth_lead(m2f(m), dur * spb * 0.9, 0.062, bright=3300, shape="saw", vib=0.004), b0, pan=0.0)
    # 브라스 강조 (마디 첫박)
    for b in range(0, 16, 2):
        ch = chords[b % 4]
        T.place(brass(m2f(ch[0] + 12), spb * 1.2, 0.07, brightness=2200), b * 4)
        T.place(brass(m2f(ch[1] + 12), spb * 1.2, 0.055, brightness=2200), b * 4)
    # 드럼
    for b in range(16):
        for i in range(4):
            T.place(kick(0.42 if i % 2 == 0 else 0.3, 0.24, f0=150, f1=45, decay=0.1), b * 4 + i)
        for i in (1, 3):
            T.place(snare(0.16, 0.16), b * 4 + i, pan=0.05)
        for i in range(8):
            T.place(hat(0.05 if i % 2 else 0.075, 0.03), b * 4 + i * 0.5, pan=0.3)
    for b in (0, 8):
        T.place(crash(0.2, 1.4), b * 4)
    L = T.buf()
    ir = make_ir(1.3, 0.35, seed=303, damp=7600)
    wet = np.stack([circular_reverb(L[:, 0], ir), circular_reverb(L[:, 1], ir)], axis=1)
    return master(L * 0.93 + wet * 0.13)


# ---------------------------------------------------------------------------
# 4) boss — C단조 138BPM, 웅장한 결전
# ---------------------------------------------------------------------------
def build_boss():
    bpm = 138
    T = Track(16, bpm, 4)
    spb = T.spb
    # Cm - Ab - Eb - Bb
    chords = [(48, 51, 55, 60), (44, 48, 51, 56), (51, 55, 58, 63), (46, 50, 53, 58)]
    # 낮은 심연 베이스 (4분음표)
    for b in range(16):
        root = chords[b % 4][0]
        for i in range(4):
            T.place(bass_saw(m2f(root - 24 + (12 if i == 3 else 0)), spb * 0.85, 0.2, cut=360, sub=0.5), b * 4 + i + 0.02)
    # 합창 패드 (마디 지속)
    for b in range(16):
        ch = chords[b % 4]
        for m in ch[:3]:
            T.place(choir(m2f(m), spb * 4, 0.05), b * 4)
    # 저음 브라스 리프
    for b in range(16):
        ch = chords[b % 4]
        T.place(brass(m2f(ch[0]), spb * 1.5, 0.11, brightness=1500, a=0.04), b * 4)
        T.place(brass(m2f(ch[1]), spb * 1.0, 0.08, brightness=1600), b * 4 + 2)
    # 멜로디 — 종소리 + 리드
    mel = [
        (0, 0, 2.0, 72), (0, 2, 1.0, 75), (0, 3, 1.0, 72),
        (1, 0, 1.5, 68), (1, 1.5, 0.5, 70), (1, 2, 2.0, 68),
        (2, 0, 1.0, 75), (2, 1, 1.0, 77), (2, 2, 1.0, 79), (2, 3, 1.0, 75),
        (3, 0, 2.0, 74), (3, 2, 1.0, 72), (3, 3, 1.0, 70),
        (4, 0, 2.0, 72), (4, 2, 1.0, 75), (4, 3, 1.0, 80),
        (5, 0, 1.5, 79), (5, 1.5, 0.5, 77), (5, 2, 2.0, 75),
        (6, 0, 1.0, 77), (6, 1, 1.0, 79), (6, 2, 1.0, 82), (6, 3, 1.0, 79),
        (7, 0, 3.0, 77), (7, 3, 1.0, 72),
    ]
    for rep in (0, 1):
        for (bar, beat, dur, m) in mel:
            b0 = (rep * 8 + bar) * 4 + beat
            d = dur * spb
            T.place(bell(m2f(m), d * 1.2, 0.075), b0, pan=0.15)
            T.place(synth_lead(m2f(m), d * 0.95, 0.05, bright=2500, shape="saw", vib=0.005), b0, pan=-0.12)
            T.place(cello(m2f(m - 12), d, 0.055, brightness=1200), b0, pan=0.0)
    # 팀파니 + 킥
    for b in range(16):
        ch = chords[b % 4]
        T.place(timpani(m2f(ch[0] - 12), 0.34, 0.6), b * 4)
        T.place(kick(0.34, 0.3, f0=130, f1=38, decay=0.13), b * 4 + 2)
        T.place(snare(0.1, 0.14), b * 4 + 1, pan=-0.05)
        T.place(snare(0.1, 0.14), b * 4 + 3, pan=-0.05)
        for i in range(4):
            T.place(hat(0.04, 0.03), b * 4 + i + 0.5, pan=0.3)
    for b in (0, 8):
        T.place(crash(0.22, 1.6), b * 4)
    L = T.buf()
    ir = make_ir(2.4, 0.62, seed=404, damp=5400)
    wet = np.stack([circular_reverb(L[:, 0], ir), circular_reverb(L[:, 1], ir)], axis=1)
    return master(L * 0.86 + wet * 0.24)


if __name__ == '__main__':
    os.makedirs('audio', exist_ok=True)
    os.makedirs('work_tmp/wordmon_bgm', exist_ok=True)
    jobs = [('wordmon-home', build_home), ('wordmon-explore', build_explore),
            ('wordmon-battle', build_battle), ('wordmon-boss', build_boss)]
    only = [a for a in sys.argv[1:] if not a.startswith('-')]
    for name, fn in jobs:
        if only and name not in only:
            continue
        L = fn()
        wav = 'work_tmp/wordmon_bgm/%s.wav' % name
        mp3 = 'audio/%s.mp3' % name
        save_wav(wav, L)
        to_mp3(wav, mp3)
        report(mp3, L)
